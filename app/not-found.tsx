import Link from "next/link";
export default function NotFound() {
  return (
    <div className="card p-6">
      <h1 className="text-xl font-bold">Not found</h1>
      <p className="text-sm mt-2">That page does not exist. <Link className="underline" href="/">Back to home</Link></p>
    </div>
  );
}
