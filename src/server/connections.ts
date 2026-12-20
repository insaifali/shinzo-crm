import "server-only";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { connect } from "node:tls";
import { randomUUID } from "node:crypto";
import ip from "ipaddr.js";
import { createTransport } from "nodemailer";
import sharp from "sharp";
import { HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { settingsFor, type SettingGroup, validateSettingValue } from "@/core/settings-registry";
import { readOrganizationSetting, readPlatformSetting } from "./settings";
import { invalid } from "./errors";

export async function storageReady() {
  return (
    await Promise.all(
      settingsFor("platform", "platform.storage").map((d) => readPlatformSetting(d.key)),
    )
  ).every(Boolean);
}
async function storage() {
  const [endpoint, region, bucket, accessKeyId, secretAccessKey] = await Promise.all(
    ["endpoint", "region", "bucket", "access_key_id", "secret_access_key"].map((k) =>
      readPlatformSetting("storage." + k),
    ),
  );
  if (
    !endpoint ||
    !region ||
    !bucket ||
    !accessKeyId ||
    !secretAccessKey ||
    !/^https:\/\/(?:[a-f0-9]{32}\.r2\.cloudflarestorage\.com|s3(?:\.[a-z0-9-]+)?\.amazonaws\.com)\/?$/.test(
      endpoint,
    ) ||
    !/^[a-z0-9-]+$/.test(region) ||
    !/^[a-z0-9][a-z0-9.-]+$/.test(bucket)
  )
    throw invalid("STORAGE", "Check the AWS S3 or Cloudflare R2 endpoint and bucket.");
  return {
    bucket,
    client: new S3Client({
      credentials: { accessKeyId, secretAccessKey },
      endpoint,
      region,
      forcePathStyle: true,
      maxAttempts: 1,
    }),
  };
}
// Pin the validated public IPv4 address throughout the request, including TLS.
async function address(host: string) {
  if (!/^[a-z0-9.-]+$/i.test(host)) throw Error();
  const { address } = await lookup(host, { family: 4 });
  if (ip.parse(address).range() !== "unicast" || address === "168.63.129.16") throw Error();
  return address;
}
async function download(url: URL, signal: AbortSignal) {
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  )
    throw Error();
  const host = await address(url.hostname);
  return new Promise<Buffer>((resolve, reject) => {
    get(
      {
        host,
        servername: url.hostname,
        headers: { Host: url.hostname },
        path: url.pathname,
        signal,
        agent: false,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject();
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res
          .on("error", reject)
          .on("aborted", () => reject())
          .on("data", (part: Buffer) => {
            size += part.length;
            if (size > 524288) {
              res.destroy();
              reject();
            } else chunks.push(part);
          })
          .on("end", () => resolve(Buffer.concat(chunks)));
      },
    ).on("error", reject);
  });
}
export async function logoChange(
  org: string,
  input: { upload?: string; logoUrl?: string; remove: boolean },
) {
  if (input.remove) return { logoPng: null, logoUrl: null };
  if (!input.upload && !input.logoUrl) return {};
  const ready = await storageReady();
  if (ready !== !!input.upload) throw invalid("LOGO", "Reload to check the current storage setup.");
  try {
    const signal = AbortSignal.timeout(10000);
    const bytes = input.upload
      ? Buffer.from(input.upload, "base64")
      : await download(new URL(input.logoUrl!), signal);
    if (
      !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
      !bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
    )
      throw Error();
    const png = await sharp(bytes, { limitInputPixels: 8000000 })
      .resize(128, 128, { fit: "inside" })
      .png()
      .toBuffer();
    if (input.upload) {
      const { client, bucket } = await storage();
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: org + "/logos/" + randomUUID() + ".png",
            Body: png,
            ContentType: "image/png",
          }),
          { abortSignal: signal },
        );
      } finally {
        client.destroy();
      }
    }
    // Serve the sanitized thumbnail without exposing bucket credentials or tracking visitors.
    return { logoPng: new Uint8Array(png), logoUrl: input.logoUrl || null };
  } catch {
    throw invalid(
      "LOGO",
      "Check storage or use a public HTTPS PNG or JPEG under 512 KB without query parameters.",
    );
  }
}
async function ping(url: URL, signal: AbortSignal) {
  const host = await address(url.hostname);
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const socket = connect(
      { host, port: Number(url.port || 6379), servername: url.hostname },
      () => {
        const args = [
          "AUTH",
          ...(url.username ? [decodeURIComponent(url.username)] : []),
          decodeURIComponent(url.password),
        ];
        socket.write(
          (url.password
            ? "*" +
              args.length +
              "\r\n" +
              args.map((a) => "$" + Buffer.byteLength(a) + "\r\n" + a + "\r\n").join("")
            : "") + "*1\r\n$4\r\nPING\r\n",
        );
      },
    );
    let reply = "";
    socket
      .on("error", reject)
      .on("close", () => reject())
      .on("data", (chunk) => {
        reply += chunk.toString();
        if (reply.includes("-") || reply.length > 100) {
          reject();
          socket.destroy();
        } else if (reply.endsWith("+PONG\r\n")) {
          resolve();
          socket.destroy();
        }
      });
    signal.addEventListener("abort", () => socket.destroy(), { once: true });
  });
}
async function probe(group: SettingGroup, org: string | undefined, signal: AbortSignal) {
  const fields = settingsFor(org ? "organization" : "platform", group).filter((d) => !d.generated);
  const values: Record<string, string> = {};
  await Promise.all(
    fields.map(async (d) => {
      const v = org ? await readOrganizationSetting(org, d.key) : await readPlatformSetting(d.key);
      if (!v || !validateSettingValue(d, v).ok)
        throw invalid("INCOMPLETE", "Complete the settings first.");
      values[d.key.split(".")[1]!] = v;
    }),
  );
  signal.throwIfAborted();
  if (group === "automation" || group === "website_form")
    return { ok: true, message: "Local settings validated. No external service required." };
  if (group === "platform.storage") {
    const { bucket, client } = await storage();
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }), { abortSignal: signal });
    } finally {
      client.destroy();
    }
  } else if (group === "platform.redis") {
    const url = new URL(values.url!);
    decodeURIComponent(url.password);
    decodeURIComponent(url.username);
    await ping(url, signal);
  } else if (group === "platform.email" || group === "email") {
    const port = Number(values.smtp_port);
    if (![465, 587].includes(port)) throw invalid("PORT", "Use SMTP port 465 or 587.");
    const host = await address(values.smtp_host!);
    signal.throwIfAborted();
    const mail = createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: true,
      tls: { servername: values.smtp_host!, rejectUnauthorized: true },
      auth: { user: values.username, pass: values.password },
      connectionTimeout: 9000,
      greetingTimeout: 9000,
      socketTimeout: 9000,
    });
    try {
      await mail.verify();
    } finally {
      mail.close();
    }
  } else {
    const endpoints: Partial<Record<SettingGroup, string>> = {
      stripe: "https://api.stripe.com/v1/account",
      meta: "https://graph.facebook.com/" + encodeURIComponent(values.page_id ?? ""),
      whatsapp: "https://graph.facebook.com/" + encodeURIComponent(values.phone_number_id ?? ""),
      xero: "https://identity.xero.com/.well-known/openid-configuration",
      "platform.google_oauth": "https://accounts.google.com/.well-known/openid-configuration",
      "platform.microsoft_oauth":
        "https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration",
      payhere:
        values.mode === "sandbox" ? "https://sandbox.payhere.lk/" : "https://www.payhere.lk/",
    };
    const token = values.secret_key || values.access_token || values.page_access_token;
    const response = await fetch(endpoints[group]!, {
      signal,
      redirect: "error",
      cache: "no-store",
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
    await response.body?.cancel();
    if (!response.ok) throw Error();
    if (!token)
      return {
        ok: true,
        limited: true,
        message:
          group === "payhere"
            ? "PayHere reachable. Merchant credentials require a checkout test."
            : "Service reachable. Credentials still require OAuth consent.",
      };
  }
  return { ok: true, message: "Connection verified." };
}
export async function checkConnection(group: SettingGroup, org?: string) {
  const signal = AbortSignal.timeout(10000);
  try {
    return await Promise.race([
      probe(group, org, signal),
      new Promise<never>((_, reject) =>
        signal.addEventListener("abort", () => reject(), { once: true }),
      ),
    ]);
  } catch {
    return {
      ok: false,
      message: signal.aborted
        ? "Timed out after 10 seconds."
        : "Check the saved fields, credentials and provider access.",
    };
  }
}
