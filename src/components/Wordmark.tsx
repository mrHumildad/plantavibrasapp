interface WordmarkProps {
  /** Show the ((~)) mark above the name. */
  withMark?: boolean
  /** Heading level; the wordmark is the page title on Home. */
  as?: 'h1' | 'p'
}

/** The official lockup: lime ((~)) mark and PLANTAVIBRAS with a hard black offset. */
export function Wordmark({ withMark = true, as: Tag = 'h1' }: WordmarkProps) {
  return (
    <div className="pv-lockup">
      {withMark && <img className="pv-logo" src="/logo-mark.svg" alt="" width={456} height={348} />}
      <Tag className="pv-wordmark">Plantavibras</Tag>
    </div>
  )
}
