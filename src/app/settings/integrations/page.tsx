import ModulePage from "../../[module]/page";
export default function Integrations() {
  return <ModulePage params={Promise.resolve({ module: "settings/integrations" })} />;
}
