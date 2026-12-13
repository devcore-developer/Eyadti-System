export default function OnboardLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "linear-gradient(180deg, #F7FBFF 0%, #EEF6FF 100%)" }}>
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] flex items-center justify-center animate-pulse">
          <span className="text-white font-extrabold text-xl">N</span>
        </div>
        <div className="h-2 w-32 rounded-full bg-slate-200 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#5BC0BE] to-[#6B9CFF] animate-pulse" />
        </div>
      </div>
    </div>
  )
}