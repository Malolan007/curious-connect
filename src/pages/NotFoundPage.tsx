import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="grid min-h-dvh place-items-center bg-mist px-4 text-center">
      <div>
        <h1 className="font-display text-4xl font-bold">Page not found</h1>
        <p className="mt-2 text-ink/60">Check the address, or head back to the join screen.</p>
        <Link to="/" className="btn-primary mt-6">Go to join screen</Link>
      </div>
    </div>
  )
}
