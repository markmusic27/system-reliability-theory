"use client";
import type { ComponentType } from "react";
import type { LabProps } from "@/lib/types";
import dynamic from "next/dynamic";

export const labs: Record<string, ComponentType<LabProps>> = {
  "01": dynamic<LabProps>(() => import("./01")),
  "02": dynamic<LabProps>(() => import("./02")),
  "03": dynamic<LabProps>(() => import("./03")),
  "04": dynamic<LabProps>(() => import("./04")),
  "05": dynamic<LabProps>(() => import("./05")),
  "06": dynamic<LabProps>(() => import("./06")),
  "07": dynamic<LabProps>(() => import("./07")),
  "08": dynamic<LabProps>(() => import("./08")),
  "09": dynamic<LabProps>(() => import("./09")),
  "10": dynamic<LabProps>(() => import("./10")),
  "11": dynamic<LabProps>(() => import("./11")),
  "12": dynamic<LabProps>(() => import("./12")),
  "13": dynamic<LabProps>(() => import("./13")),
  "14": dynamic<LabProps>(() => import("./14")),
  "15": dynamic<LabProps>(() => import("./15")),
  "16": dynamic<LabProps>(() => import("./16")),
};
