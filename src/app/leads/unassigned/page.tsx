import { Directory, type Query } from "../directory";
export default function Page({ searchParams }: { searchParams: Query }) {
  return <Directory query={searchParams} queue />;
}
