export default function Loading() {
  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6" aria-label="Loading">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="h-10 w-56 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0,1,2,3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-white border border-slate-200" />)}
        </div>
        <div className="h-96 animate-pulse rounded-xl bg-white border border-slate-200" />
      </div>
    </div>
  );
}
