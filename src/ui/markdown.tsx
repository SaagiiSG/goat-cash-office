import type { ReactNode } from 'react'

function inline(text: string, key: string): ReactNode[] {
  // **bold** and `code`; everything else stays text, so bot output can never inject HTML.
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={`${key}-${i}`} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>
    return part
  })
}

/** A small, safe Markdown subset for bot results: headings, lists, paragraphs, bold, code. */
export function renderMarkdown(text: string): ReactNode {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/)
  return blocks.map((block, b) => {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    if (!lines.length) return null
    const heading = lines[0].match(/^(#{1,3})\s+(.*)$/)
    if (heading && lines.length === 1) {
      const level = heading[1].length
      const cls = 'font-semibold tracking-tight text-foreground'
      if (level === 1) return <h2 key={b} className={`${cls} mt-5 mb-2 text-lg`}>{inline(heading[2], `h${b}`)}</h2>
      if (level === 2) return <h3 key={b} className={`${cls} mt-5 mb-2 text-base`}>{inline(heading[2], `h${b}`)}</h3>
      return <h4 key={b} className={`${cls} mt-4 mb-1.5 text-sm`}>{inline(heading[2], `h${b}`)}</h4>
    }
    if (lines.every((l) => /^\s*[-*]\s+/.test(l)))
      return (
        <ul key={b} className="my-2 list-disc space-y-1 pl-5">
          {lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*[-*]\s+/, ''), `${b}-${i}`)}</li>)}
        </ul>
      )
    if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l)))
      return (
        <ol key={b} className="my-2 list-decimal space-y-1 pl-5">
          {lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*\d+[.)]\s+/, ''), `${b}-${i}`)}</li>)}
        </ol>
      )
    return (
      <p key={b} className="my-2 leading-relaxed">
        {lines.map((l, i) => (
          <span key={i}>
            {i > 0 && <br />}
            {inline(l, `${b}-${i}`)}
          </span>
        ))}
      </p>
    )
  })
}
