import { Building2 } from 'lucide-react'

const sizes = {
  large: { icon: 30, text: 26 },
  compact: { icon: 24, text: 22 },
}

export default function Brand({ size }: { size: keyof typeof sizes }) {
  const { icon, text } = sizes[size]
  return (
    <div className="brand" style={{ fontSize: text }}>
      <Building2 size={icon} aria-hidden="true" />
      <span>ValuGrid</span>
    </div>
  )
}
