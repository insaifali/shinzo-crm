import { Directory, type Query } from "../contacts/directory";
export default function Companies({ searchParams }: { searchParams: Query }) {
  return <Directory query={searchParams} company />;
}
