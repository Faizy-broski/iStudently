export const metadata = { title: 'J Periodic Table' }

export default function ParentZperiodPage() {
  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 64px)' }}>
      <iframe
        src="/zperiod/index.html"
        sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
        allow="fullscreen"
        className="w-full flex-1 border-none"
        title="Zperiod Interactive Periodic Table"
      />
    </div>
  )
}
