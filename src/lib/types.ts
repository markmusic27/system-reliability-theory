import type { QuizSessionSpec, QuizSessionResponseMap } from './quiz-session'

export interface Section {
  id: string
  title: string
  body: string
  refs: string[]
  math?: string
}

export interface Lesson {
  hook: string
  prediction: string
  sections: Section[]
  labAfter: string
  debrief: string
  decision: string
  modelAnswer: string
}

export type LabState = Record<string, number | string | boolean>
export type LabProps = { value: LabState, onChange: (patch: LabState) => void }
export interface Chapter {
  id: string
  number: number
  nn: string
  date: string
  title: string
  topic: string
  group: string
  minutes: number
  lab: string
  sourceTitle: string
  range: number[]
  sections: Record<string,{ title: string, page: number } | undefined>
}

export type ChapterRecord = {
  block?: string
  note?: string
  prediction?: string
  decision?: string
  lab?: LabState
  done?: boolean
  opened?: boolean
  modelVisible?: boolean
}
export interface Attempt {
  spec: QuizSessionSpec
  responses: QuizSessionResponseMap
  submitted?: { at: number, score: number, missed: string[] }
}
export type StudyData = {
  version: 1
  records: Record<string, ChapterRecord>
  attempts: Record<string, Attempt[]>
  last?: string
}
