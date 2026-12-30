import '@fontsource-variable/dm-sans'
import '@fontsource/dm-serif-display/latin-400.css'
import '@fontsource/dm-serif-display/latin-400-italic.css'
import './style.css'
import type { ReactNode } from 'react'
export const metadata = {
  title: 'Rihal | Find your next stay',
  description: 'Discover and book handpicked stays around the world.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  )
}
