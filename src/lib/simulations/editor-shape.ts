// Shared shapes for the scenario editor.
// Kept outside the "use client" module so the server page can build the
// initial graph for a brand-new scenario without importing client code.

export interface EditorAnswer {
  id?: string;
  text: string;
  textAr: string;
  order?: number;
  isCorrect: boolean;
  scoreDelta: number;
  isCritical: boolean;
  isUnsafe: boolean;
  nextStageKey: string | null;
  outcomeMediaId: string | null;
  consequence: string;
  consequenceAr: string;
}

export interface EditorQuestion {
  id?: string;
  type: string;
  text: string;
  textAr: string;
  points: number;
  order?: number;
  explanation: string;
  explanationAr: string;
  isActive: boolean;
  answers: EditorAnswer[];
}

export interface EditorStage {
  id?: string;
  key: string;
  order?: number;
  title: string;
  titleAr: string;
  narrative: string;
  narrativeAr: string;
  isDecision: boolean;
  timeLimitSec: number | null;
  atmosphere: string;
  nextStageKey: string | null;
  mediaId: string | null;
  audioMediaId: string | null;
  questions: EditorQuestion[];
}

export interface EditorScenario {
  id: string;
  refNumber: string;
  code: string;
  status: string;
  version: number;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  category: string;
  fireClass: string;
  difficulty: string;
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  retakeCooldownHours: number;
  criticalFailEnabled: boolean;
  coverImageUrl: string | null;
  sceneVideoUrl: string | null;
  scene: string | null;
  stages: EditorStage[];
}

export function blankAnswer(correct = false): EditorAnswer {
  return {
    text: "",
    textAr: "",
    isCorrect: correct,
    scoreDelta: 0,
    isCritical: false,
    isUnsafe: false,
    nextStageKey: null,
    outcomeMediaId: null,
    consequence: "",
    consequenceAr: "",
  };
}

export function blankQuestion(): EditorQuestion {
  return {
    type: "SINGLE_CHOICE",
    text: "",
    textAr: "",
    points: 20,
    explanation: "",
    explanationAr: "",
    isActive: true,
    answers: [blankAnswer(true), blankAnswer(false)],
  };
}

export function blankStage(index: number): EditorStage {
  return {
    key: `STAGE_${index + 1}`,
    title: "",
    titleAr: "",
    narrative: "",
    narrativeAr: "",
    isDecision: false,
    timeLimitSec: null,
    atmosphere: "NONE",
    nextStageKey: null,
    mediaId: null,
    audioMediaId: null,
    questions: [],
  };
}

export function emptyScenario(defaults?: Partial<EditorScenario>): EditorScenario {
  return {
    id: "new",
    refNumber: "",
    code: "",
    status: "DRAFT",
    version: 1,
    title: "",
    titleAr: "",
    description: "",
    descriptionAr: "",
    category: "OTHER",
    fireClass: "",
    difficulty: "MEDIUM",
    durationMinutes: 15,
    passScore: 80,
    maxAttempts: 2,
    retakeCooldownHours: 1,
    criticalFailEnabled: true,
    coverImageUrl: null,
    sceneVideoUrl: null,
    scene: null,
    stages: [blankStage(0)],
    ...defaults,
  };
}
