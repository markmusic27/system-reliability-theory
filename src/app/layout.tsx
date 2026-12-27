import type { Metadata } from 'next'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import 'katex/dist/katex.min.css'
import './globals.css'
import './labs.css'
import Header from '@/components/Header'
import { StudySync } from '@/lib/progress'

export const metadata: Metadata = {
  title:{default:'Reliability Engineering',template:'%s · Reliability Engineering'},
  description:'Sixteen field lessons in the reliability of robot fleets.',
  robots:{index:false,follow:false},
}
const theme = `try{let pref=localStorage.getItem("reliability.theme");document.documentElement.dataset.theme=(pref==="light"||pref==="dark")?pref:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch{}`
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en" suppressHydrationWarning className={GeistMono.variable+" "+GeistSans.variable}>
    <head>
      <script dangerouslySetInnerHTML={{__html:theme}} />
      <link rel="preload" href="/fonts/cmu/cmu-serif-500-roman.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/>
      <link rel="preload" href="/fonts/cmu/cmu-serif-700-roman.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/>
    </head>
    <body><a className="skip-nav" href="#main">Skip to content</a><Header/><StudySync/><div id="main">{children}</div></body>
  </html>
}
