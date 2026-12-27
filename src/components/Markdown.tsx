import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeKatex from 'rehype-katex'

const inlineComponents: Components = {
  p: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}
const blockComponents: Components = {
  table: ({ children }: { children?: ReactNode }) => (
    <div className="table-wrap"><table>{children}</table></div>
  ),
}

/**
 * remark-math only treats `$$` as display math when each fence sits on a line
 * of its own. Lessons write `$$ ... $$` on one line or with the fences inline,
 * so give every display span its own block. Table rows are left alone.
 */
export function displayMath(source: string) {
  return source
    .split(/(```[\s\S]*?```)/)
    .map((part, index) =>
      index % 2
        ? part
        : part.replace(/\$\$([\s\S]+?)\$\$/g, (match, body: string, offset: number, whole: string) => {
            const lineStart = whole.lastIndexOf('\n', offset) + 1
            if (whole.slice(lineStart, offset).trimStart().startsWith('|')) return match
            return `\n\n$$\n${body.trim()}\n$$\n\n`
          }),
    )
    .join('')
}

export default function Markdown({ children, inline = false }: { children: string; inline?: boolean }) {
  const Wrapper = inline ? 'span' : 'div'
  return (
    <Wrapper className="prose">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: false, trust: false, throwOnError: false }]]}
        components={inline ? inlineComponents : blockComponents}
      >
        {inline ? children : displayMath(children)}
      </ReactMarkdown>
    </Wrapper>
  )
}
