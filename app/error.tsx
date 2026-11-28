"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card p-6">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="text-sm mt-2">The page hit an error. Nothing was sent. Please try again.</p>
      <button className="btn mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
