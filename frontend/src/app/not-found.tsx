import Link from "next/link";
export default function NotFound() {
  return <div className="wrap text-center py-24">
    <h1 className="page-heading">We couldn’t find that page</h1>
    <Link href="/vehicles" className="action dark mt-6">Browse rental cars</Link>
  </div>;
}
