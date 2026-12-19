"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CirclePlus,
  Eye,
  FileCheck2,
  Save,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Button, Input, Label, Select, Textarea } from "@/components/ui";
import { StatusBadge } from "@/components/bits";
import { api, ApiError, uploadMedia } from "@/lib/client/api";
import {
  blankAnswer,
  blankQuestion,
  blankStage,
  type EditorAnswer,
  type EditorQuestion,
  type EditorScenario,
  type EditorStage,
} from "@/lib/simulations/editor-shape";
import { useI18n } from "@/lib/i18n/context";

// ── Types ────────────────────────────────────────────────────────────────

export type { EditorAnswer, EditorQuestion, EditorScenario, EditorStage };

const CATEGORIES = [
  "ELECTRICAL_TRANSFORMER_FIRE",
  "WOODEN_ROOM_FIRE",
  "GASOLINE_FIRE",
  "KITCHEN_OIL_FIRE",
  "WAREHOUSE_FIRE",
  "ELECTRICAL_PANEL_FIRE",
  "INDUSTRIAL_EQUIPMENT_FIRE",
  "OTHER",
];

const QUESTION_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "HAZARD_ID",
  "SEQUENCE",
  "DECISION",
];

const ATMOSPHERES = ["NONE", "SMOKE", "FLAME", "SPARKS", "SMOKE_AND_FLAME"];

interface MediaItem {
  id: string;
  url: string;
  type: string;
  alt: string | null;
  altAr: string | null;
}

/** Selects a clip from the scenario library, or uploads a new one on the spot. */
function MediaPicker({
  label,
  value,
  onChange,
  items,
  types,
  disabled,
  onUpload,
  accept,
}: {
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  items: MediaItem[];
  types: string[];
  disabled: boolean;
  onUpload: (file: File) => Promise<MediaItem | null>;
  accept: string;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const filtered = items.filter((item) => types.includes(item.type));
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-1.5">
        <Select
          value={value ?? ""}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">{t("None", "لا شيء")}</option>
          {filtered.map((item) => (
            <option key={item.id} value={item.id}>
              {item.type}: {(item.alt || item.url).slice(0, 42)}
            </option>
          ))}
        </Select>
        {!disabled && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onUpload(file).then((created) => { if (created) onChange(created.id); });
                event.target.value = "";
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              title={t("Upload to library", "رفع إلى المكتبة")}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

const normalize = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

// ── Editor ────────────────────────────────────────────────────────────────

export function ScenarioEditor({
  initial,
  role,
  isNew,
}: {
  initial: EditorScenario;
  role: string;
  isNew: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [scenario, setScenario] = useState<EditorScenario>(initial);
  const [openStages, setOpenStages] = useState<number[]>([0]);
  const [error, setError] = useState<string[]>([]);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  const keys = useMemo(() => scenario.stages.map((stage) => stage.key).filter(Boolean), [scenario.stages]);
  const editable = scenario.status === "DRAFT";
  const isAdmin = role === "ADMIN";
  const canApprove = role === "ADMIN" || role === "REVIEWER";

  async function loadMedia() {
    if (!scenario.id || scenario.id === "new") {
      setMedia([]);
      return;
    }
    try {
      const response = await api.get<{ items: MediaItem[] }>(`/api/simulations/media?scenarioId=${scenario.id}`);
      setMedia(response.items);
    } catch {
      setMedia([]);
    }
  }

  useEffect(() => {
    void loadMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id]);

  async function uploadToLibrary(file: File): Promise<MediaItem | null> {
    setUploading(true);
    setError([]);
    try {
      const created = await uploadMedia(scenario.id, file);
      await loadMedia();
      return created;
    } catch (cause) {
      readErrors(cause);
      return null;
    } finally {
      setUploading(false);
    }
  }

  function patchScenario(patch: Partial<EditorScenario>) {
    setScenario((current) => ({ ...current, ...patch }));
  }

  function patchStage(index: number, patch: Partial<EditorStage>) {
    setScenario((current) => ({
      ...current,
      stages: current.stages.map((stage, position) =>
        position === index ? { ...stage, ...patch } : stage,
      ),
    }));
  }

  function patchQuestion(stageIndex: number, questionIndex: number, patch: Partial<EditorQuestion>) {
    setScenario((current) => ({
      ...current,
      stages: current.stages.map((stage, position) =>
        position === stageIndex
          ? {
              ...stage,
              questions: stage.questions.map((question, qIndex) =>
                qIndex === questionIndex ? { ...question, ...patch } : question,
              ),
            }
          : stage,
      ),
    }));
  }

  function patchAnswer(
    stageIndex: number,
    questionIndex: number,
    answerIndex: number,
    patch: Partial<EditorAnswer>,
  ) {
    setScenario((current) => ({
      ...current,
      stages: current.stages.map((stage, position) =>
        position === stageIndex
          ? {
              ...stage,
              questions: stage.questions.map((question, qIndex) =>
                qIndex === questionIndex
                  ? {
                      ...question,
                      answers: question.answers.map((answer, aIndex) =>
                        aIndex === answerIndex ? { ...answer, ...patch } : answer,
                      ),
                    }
                  : question,
              ),
            }
          : stage,
      ),
    }));
  }

  function moveStage(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= scenario.stages.length) return;
    setScenario((current) => {
      const stages = [...current.stages];
      [stages[index], stages[target]] = [stages[target], stages[index]];
      return { ...current, stages };
    });
  }

  function addStage() {
    const nextIndex = scenario.stages.length;
    setScenario((current) => ({ ...current, stages: [...current.stages, blankStage(current.stages.length)] }));
    setOpenStages((open) => [...open, nextIndex]);
  }

  function removeStage(index: number) {
    setScenario((current) => ({
      ...current,
      stages: current.stages.filter((_, position) => position !== index),
    }));
  }

  function toggleStage(index: number) {
    setOpenStages((open) =>
      open.includes(index) ? open.filter((item) => item !== index) : [...open, index],
    );
  }

  function payload() {
    return {
      ...scenario,
      stages: scenario.stages.map((stage, index) => ({
        ...stage,
        order: index,
        key: stage.key.trim(),
        questions: stage.questions.map((question, qIndex) => ({
          ...question,
          order: qIndex,
          answers: question.answers.map((answer, aIndex) => ({ ...answer, order: aIndex })),
        })),
      })),
    };
  }

  function readErrors(cause: unknown) {
    if (cause instanceof ApiError) {
      const message = cause.message ?? "";
      setError(message.split(" · ").filter(Boolean));
    } else {
      setError([t("Unexpected error while saving.", "خطأ غير متوقع أثناء الحفظ.")]);
    }
  }

  async function save() {
    setBusy("save");
    setError([]);
    setOk(null);
    try {
      const body = payload();
      if (isNew) {
        const created = await api.post<{ id: string }>("/api/simulations/scenarios", body);
        setOk(t("Scenario created as a draft.", "أُنشئ السيناريو كمسودة."));
        router.replace(`/scenario-library/${created.id}`);
        router.refresh();
      } else {
        await api.patch(`/api/simulations/scenarios/${scenario.id}`, body);
        setOk(t("Draft saved.", "تم حفظ المسودة."));
        router.refresh();
      }
    } catch (cause) {
      readErrors(cause);
    } finally {
      setBusy(null);
    }
  }

  async function workflow(action: string) {
    if (action === "publish") {
      if (!window.confirm(t("Publish this scenario to trainees?", "نشر هذا السيناريو للمتدربين؟"))) return;
    }
    if (action === "archive") {
      if (!window.confirm(t("Archive this scenario? It will disappear from the catalogue.", "أرشفة هذا السيناريو؟ سيختفي من الكتالوج."))) return;
    }
    let notes: string | null = null;
    if (action === "return") {
      notes = window.prompt(t("What must the trainer change?", "ما الذي يجب على المدرب تغييره؟")) ?? null;
      if (!notes?.trim()) return;
    }
    if (action === "approve") {
      notes = window.prompt(t("Optional approval note:", "ملاحظة الاعتماد (اختياري):")) ?? null;
    }

    setBusy(action);
    setError([]);
    setOk(null);
    try {
      const response = await api.post<{ scenario?: { id: string }; forked?: boolean }>(
        `/api/simulations/scenarios/${scenario.id}/workflow`,
        { action, notes },
      );
      setOk(
        action === "revise"
          ? t("A new draft version was created.", "أُنشئت نسخة مسودة جديدة.")
          : t("Workflow updated.", "تم تحديث سير العمل."),
      );
      if (action === "revise" && response.scenario?.id) {
        router.push(`/scenario-library/${response.scenario.id}`);
      } else {
        router.refresh();
        const refreshed = await api.get<EditorScenario>(`/api/simulations/scenarios/${scenario.id}`);
        setScenario({ ...refreshed, stages: refreshed.stages ?? [] });
      }
    } catch (cause) {
      readErrors(cause);
    } finally {
      setBusy(null);
    }
  }

  async function preview() {
    setBusy("preview");
    setError([]);
    try {
      const response = await api.post<{ runUrl: string }>("/api/simulations/attempts", {
        scenarioId: scenario.id,
        preview: true,
      });
      router.push(response.runUrl);
    } catch (cause) {
      readErrors(cause);
    } finally {
      setBusy(null);
    }
  }

  async function uploadCover(file: File) {
    setUploading(true);
    setError([]);
    try {
      const media = await uploadMedia(scenario.id, file);
      patchScenario({ coverImageUrl: media.url });
    } catch (cause) {
      readErrors(cause);
    } finally {
      setUploading(false);
    }
  }

  async function uploadSceneVideo(file: File) {
    setUploading(true);
    setError([]);
    try {
      const media = await uploadMedia(scenario.id, file);
      patchScenario({ sceneVideoUrl: media.url });
    } catch (cause) {
      readErrors(cause);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl pb-24">
      {/* Header */}
      <div className="sticky top-16 z-20 -mx-4 mb-4 border-b border-line-soft bg-ink/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <button
                onClick={() => router.push("/scenario-library")}
                className="text-xs font-semibold text-slate-400 hover:text-white"
              >
                ← {t("Library", "المكتبة")}
              </button>
              <StatusBadge
                status={scenario.status}
                label={t(
                  { DRAFT: "Draft", PENDING_REVIEW: "Pending review", APPROVED: "Approved", PUBLISHED: "Published", ARCHIVED: "Archived" }[
                    scenario.status
                  ] ?? scenario.status,
                  { DRAFT: "مسودة", PENDING_REVIEW: "بانتظار المراجعة", APPROVED: "معتمد", PUBLISHED: "منشور", ARCHIVED: "مؤرشف" }[
                    scenario.status
                  ] ?? scenario.status,
                )}
              />
              <Badge tone="slate">v{scenario.version}</Badge>
              {scenario.refNumber && <span className="text-[11px] text-slate-500">{scenario.refNumber}</span>}
            </div>
            <h1 className="mt-1 truncate text-lg font-bold text-white">
              {scenario.title || t("New scenario", "سيناريو جديد")}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isNew && (
              <Button variant="outline" size="sm" onClick={preview} loading={busy === "preview"}>
                <Eye className="h-3.5 w-3.5" />
                {t("Preview", "معاينة")}
              </Button>
            )}
            {editable && (
              <Button size="sm" onClick={save} loading={busy === "save"}>
                <Save className="h-3.5 w-3.5" />
                {t("Save draft", "حفظ المسودة")}
              </Button>
            )}
            {!isNew && scenario.status === "DRAFT" && (
              <Button size="sm" variant="secondary" onClick={() => workflow("submit")} loading={busy === "submit"}>
                <Send className="h-3.5 w-3.5" />
                {t("Submit for review", "إرسال للمراجعة")}
              </Button>
            )}
            {!isNew && scenario.status === "PENDING_REVIEW" && canApprove && (
              <>
                <Button size="sm" variant="success" onClick={() => workflow("approve")} loading={busy === "approve"}>
                  <FileCheck2 className="h-3.5 w-3.5" />
                  {t("Approve", "اعتماد")}
                </Button>
                <Button size="sm" variant="danger" onClick={() => workflow("return")} loading={busy === "return"}>
                  {t("Return", "إعادة")}
                </Button>
              </>
            )}
            {!isNew && scenario.status === "APPROVED" && isAdmin && (
              <Button size="sm" onClick={() => workflow("publish")} loading={busy === "publish"}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t("Publish", "نشر")}
              </Button>
            )}
            {!isNew && (scenario.status === "PUBLISHED" || scenario.status === "APPROVED") && (
              <Button size="sm" variant="outline" onClick={() => workflow("revise")} loading={busy === "revise"}>
                {t("New revision", "نسخة جديدة")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {error.length > 0 && (
        <div className="mb-4 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-bold text-rose">
            <AlertTriangle className="h-4 w-4" />
            {t("Please fix the following before continuing:", "يُرجى تصحيح ما يلي قبل المتابعة:")}
          </p>
          <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-xs text-rose/90">
            {error.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {ok && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-mint/35 bg-mint/10 px-4 py-3 text-sm text-mint">
          <CheckCircle2 className="h-4 w-4" />
          {ok}
        </div>
      )}
      {!editable && (
        <div className="mb-4 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-xs text-amber">
          {t(
            "This version is locked. Start a new revision to make changes — published attempts keep their own frozen copy.",
            "هذه النسخة مقفلة. ابدأ نسخة جديدة لإجراء تغييرات — تحتفظ المحاولات المنشورة بنسختها المجمّدة.",
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Metadata */}
        <div className="panel space-y-3 p-5 lg:col-span-1">
          <h2 className="text-sm font-bold text-white">{t("Scenario settings", "إعدادات السيناريو")}</h2>

          <div>
            <Label>{t("Title (English)", "العنوان (إنجليزي)")}</Label>
            <Input
              value={scenario.title}
              disabled={!editable}
              onChange={(event) => patchScenario({ title: event.target.value })}
            />
          </div>
          <div>
            <Label>{t("Title (Arabic)", "العنوان (عربي)")}</Label>
            <Input
              value={scenario.titleAr}
              disabled={!editable}
              dir="rtl"
              onChange={(event) => patchScenario({ titleAr: event.target.value })}
            />
          </div>
          <div>
            <Label>{t("Description (English)", "الوصف (إنجليزي)")}</Label>
            <Textarea
              value={scenario.description}
              disabled={!editable}
              className="min-h-16"
              onChange={(event) => patchScenario({ description: event.target.value })}
            />
          </div>
          <div>
            <Label>{t("Description (Arabic)", "الوصف (عربي)")}</Label>
            <Textarea
              value={scenario.descriptionAr}
              disabled={!editable}
              dir="rtl"
              className="min-h-16"
              onChange={(event) => patchScenario({ descriptionAr: event.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{t("Category", "الفئة")}</Label>
              <Select
                value={scenario.category}
                disabled={!editable}
                onChange={(event) => patchScenario({ category: event.target.value })}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>{t("Fire class", "فئة الحريق")}</Label>
              <Input
                value={scenario.fireClass}
                disabled={!editable}
                placeholder="A / B / F / ELECTRICAL"
                onChange={(event) => patchScenario({ fireClass: event.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{t("Difficulty", "الصعوبة")}</Label>
              <Select
                value={scenario.difficulty}
                disabled={!editable}
                onChange={(event) => patchScenario({ difficulty: event.target.value })}
              >
                <option value="EASY">{t("Easy", "سهل")}</option>
                <option value="MEDIUM">{t("Medium", "متوسط")}</option>
                <option value="HARD">{t("Hard", "صعب")}</option>
              </Select>
            </div>
            <div>
              <Label>{t("Duration (minutes)", "المدة (دقائق)")}</Label>
              <Input
                type="number"
                min={1}
                max={240}
                value={scenario.durationMinutes}
                disabled={!editable}
                onChange={(event) => patchScenario({ durationMinutes: Number(event.target.value) })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{t("Pass score (%)", "درجة النجاح (%)")}</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={scenario.passScore}
                disabled={!editable}
                onChange={(event) => patchScenario({ passScore: Number(event.target.value) })}
              />
            </div>
            <div>
              <Label>{t("Max attempts", "أقصى محاولات")}</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={scenario.maxAttempts}
                disabled={!editable}
                onChange={(event) => patchScenario({ maxAttempts: Number(event.target.value) })}
              />
            </div>
          </div>

          <div>
            <Label>{t("Retake cooldown (hours)", "فترة الانتظار بين المحاولات (ساعات)")}</Label>
            <Input
              type="number"
              min={0}
              max={720}
              value={scenario.retakeCooldownHours}
              disabled={!editable}
              onChange={(event) => patchScenario({ retakeCooldownHours: Number(event.target.value) })}
            />
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-line-soft px-3 py-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={scenario.criticalFailEnabled}
              disabled={!editable}
              onChange={(event) => patchScenario({ criticalFailEnabled: event.target.checked })}
              className="accent-[#ff6b2c]"
            />
            {t("Critical safety error: -20 deduction (pass is final combined score 70+)", "خطأ سلامة حرج: خصم 20 (النجاح بالدرجة النهائية المجموعة 70 فأعلى)")}
          </label>

          <div>
            <Label>{t("Cover image URL", "رابط صورة الغلاف")}</Label>
            <div className="flex gap-2">
              <Input
                value={scenario.coverImageUrl ?? ""}
                disabled={!editable}
                onChange={(event) => patchScenario({ coverImageUrl: event.target.value || null })}
                placeholder="/simulations/scenes/…"
              />
              {!isNew && editable && (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadCover(file);
                    }}
                  />
                  <Button
                    size="icon"
                    variant="secondary"
                    loading={uploading}
                    onClick={() => fileRef.current?.click()}
                    title={t("Upload", "رفع")}
                  >
                    <Upload className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
            {scenario.coverImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={scenario.coverImageUrl}
                alt=""
                className="mt-2 h-24 w-full rounded-lg border border-line object-cover"
              />
            )}
          </div>

          <div>
            <Label>{t("Live scene video URL", "رابط فيديو المشهد الحي")}</Label>
            <div className="flex gap-2">
              <Input
                value={scenario.sceneVideoUrl ?? ""}
                disabled={!editable}
                onChange={(event) => patchScenario({ sceneVideoUrl: event.target.value || null })}
                placeholder="/simulations/videos/…"
              />
              {!isNew && editable && (
                <>
                  <input
                    ref={videoRef}
                    type="file"
                    accept="video/mp4,video/webm"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadSceneVideo(file);
                    }}
                  />
                  <Button
                    size="icon"
                    variant="secondary"
                    loading={uploading}
                    onClick={() => videoRef.current?.click()}
                    title={t("Upload video", "رفع فيديو")}
                  >
                    <Upload className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
            <p className="mt-1 text-[10px] leading-4 subtle">
              {t(
                "A short muted clip (5–8 s) plays behind every stage. Leave it empty to show the cover image only.",
                "مقطع قصير صامت (5–8 ثوانٍ) يشتغل خلف كل مرحلة. اتركه فارغاً لعرض صورة الغلاف فقط.",
              )}
            </p>
            {scenario.sceneVideoUrl && (
              <video
                src={scenario.sceneVideoUrl}
                muted
                loop
                playsInline
                controls
                className="mt-2 h-28 w-full rounded-lg border border-line object-cover"
              />
            )}
          </div>
        </div>

        {/* Stages */}
        <div className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              {t("Stages", "المراحل")} <span className="text-slate-500">({scenario.stages.length})</span>
            </h2>
            {editable && (
              <Button size="sm" variant="secondary" onClick={addStage}>
                <CirclePlus className="h-3.5 w-3.5" />
                {t("Add stage", "إضافة مرحلة")}
              </Button>
            )}
          </div>

          {scenario.stages.map((stage, index) => {
            const open = openStages.includes(index);
            return (
              <section key={index} className="panel overflow-hidden p-0">
                <div className="flex items-center gap-2 border-b border-line-soft px-3 py-2.5">
                  <button
                    onClick={() => toggleStage(index)}
                    className="grid h-6 w-6 place-items-center rounded-md bg-white/5 text-slate-400 hover:text-white"
                  >
                    {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  <span className="rounded-md border border-line px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                    {index + 1}
                  </span>
                  <button onClick={() => toggleStage(index)} className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-[13px] font-semibold text-slate-100">
                      {stage.title || t("Untitled stage", "مرحلة بلا عنوان")}
                    </span>
                    <span className="block truncate text-[10px] text-slate-500">
                      {stage.key} · {stage.isDecision ? t("decision", "قرار") : t("narrative", "سرد")} ·{" "}
                      {stage.atmosphere}
                    </span>
                  </button>
                  {editable && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveStage(index, -1)}
                        disabled={index === 0}
                        className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-30"
                        title={t("Move up", "أعلى")}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveStage(index, 1)}
                        disabled={index === scenario.stages.length - 1}
                        className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-30"
                        title={t("Move down", "أسفل")}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeStage(index)}
                        className="rounded p-1 text-slate-500 hover:text-rose"
                        title={t("Delete stage", "حذف المرحلة")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {open && (
                  <div className="space-y-3 p-4">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <Label>{t("Stage key", "مفتاح المرحلة")}</Label>
                        <Input
                          value={stage.key}
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { key: normalize(event.target.value) })}
                        />
                      </div>
                      <div>
                        <Label>{t("Title (English)", "العنوان (إنجليزي)")}</Label>
                        <Input
                          value={stage.title}
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { title: event.target.value })}
                        />
                      </div>
                      <div>
                        <Label>{t("Title (Arabic)", "العنوان (عربي)")}</Label>
                        <Input
                          value={stage.titleAr}
                          dir="rtl"
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { titleAr: event.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <Label>{t("Narrative (English)", "السرد (إنجليزي)")}</Label>
                        <Textarea
                          value={stage.narrative}
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { narrative: event.target.value })}
                        />
                      </div>
                      <div>
                        <Label>{t("Narrative (Arabic)", "السرد (عربي)")}</Label>
                        <Textarea
                          value={stage.narrativeAr}
                          dir="rtl"
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { narrativeAr: event.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-4">
                      <div>
                        <Label>{t("Atmosphere", "الأجواء")}</Label>
                        <Select
                          value={stage.atmosphere}
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { atmosphere: event.target.value })}
                        >
                          {ATMOSPHERES.map((preset) => (
                            <option key={preset} value={preset}>
                              {preset.replace(/_/g, " ")}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label>{t("Next stage", "المرحلة التالية")}</Label>
                        <Select
                          value={stage.nextStageKey ?? ""}
                          disabled={!editable}
                          onChange={(event) =>
                            patchStage(index, { nextStageKey: event.target.value || null })
                          }
                        >
                          <option value="">{t("Auto / finish", "تلقائي / إنهاء")}</option>
                          {keys
                            .filter((key) => key !== stage.key)
                            .map((key) => (
                              <option key={key} value={key}>
                                {key}
                              </option>
                            ))}
                        </Select>
                      </div>
                      <div>
                        <Label>{t("Time limit (seconds)", "حد زمني (ثوانٍ)")}</Label>
                        <Input
                          type="number"
                          min={0}
                          value={stage.timeLimitSec ?? ""}
                          disabled={!editable}
                          placeholder="—"
                          onChange={(event) =>
                            patchStage(index, {
                              timeLimitSec: event.target.value ? Number(event.target.value) : null,
                            })
                          }
                        />
                      </div>
                      <label className="flex items-end gap-2 pb-2 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={stage.isDecision}
                          disabled={!editable}
                          onChange={(event) => patchStage(index, { isDecision: event.target.checked })}
                          className="accent-[#ff6b2c]"
                        />
                        {t("Decision stage", "مرحلة قرار")}
                      </label>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <MediaPicker
                        label={t("Scene video / image", "فيديو المشهد / صورة")}
                        value={stage.mediaId}
                        onChange={(value) => patchStage(index, { mediaId: value })}
                        items={media}
                        types={["VIDEO", "IMAGE", "DIAGRAM"]}
                        disabled={!editable}
                        onUpload={uploadToLibrary}
                        accept="video/*,image/*"
                      />
                      <MediaPicker
                        label={t("Scene audio", "صوت المشهد")}
                        value={stage.audioMediaId}
                        onChange={(value) => patchStage(index, { audioMediaId: value })}
                        items={media}
                        types={["AUDIO"]}
                        disabled={!editable}
                        onUpload={uploadToLibrary}
                        accept="audio/*"
                      />
                    </div>

                    {stage.isDecision && (
                      <div className="space-y-3 rounded-xl border border-line-soft bg-black/20 p-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                            {t("Questions", "الأسئلة")}
                          </h3>
                          {editable && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                patchStage(index, { questions: [...stage.questions, blankQuestion()] })
                              }
                            >
                              <CirclePlus className="h-3.5 w-3.5" />
                              {t("Question", "سؤال")}
                            </Button>
                          )}
                        </div>

                        {stage.questions.length === 0 && (
                          <p className="text-[11px] text-amber">
                            {t("A decision stage needs at least one question.", "مرحلة القرار تحتاج سؤالاً واحداً على الأقل.")}
                          </p>
                        )}

                        {stage.questions.map((question, qIndex) => (
                          <div key={qIndex} className="rounded-lg border border-line bg-panel/60 p-3">
                            <div className="mb-2 flex items-center justify-between">
                              <span className="text-[11px] font-bold text-slate-400">
                                {t("Question", "سؤال")} {qIndex + 1}
                              </span>
                              {editable && stage.questions.length > 1 && (
                                <button
                                  onClick={() =>
                                    patchStage(index, {
                                      questions: stage.questions.filter((_, position) => position !== qIndex),
                                    })
                                  }
                                  className="text-slate-500 hover:text-rose"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="grid gap-2 sm:grid-cols-4">
                              <div>
                                <Label>{t("Type", "النوع")}</Label>
                                <Select
                                  value={question.type}
                                  disabled={!editable}
                                  onChange={(event) =>
                                    patchQuestion(index, qIndex, { type: event.target.value })
                                  }
                                >
                                  {QUESTION_TYPES.map((type) => (
                                    <option key={type} value={type}>
                                      {type.replace(/_/g, " ")}
                                    </option>
                                  ))}
                                </Select>
                              </div>
                              <div>
                                <Label>{t("Points", "النقاط")}</Label>
                                <Input
                                  type="number"
                                  min={1}
                                  value={question.points}
                                  disabled={!editable}
                                  onChange={(event) =>
                                    patchQuestion(index, qIndex, { points: Number(event.target.value) })
                                  }
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <Label>{t("Question (English)", "السؤال (إنجليزي)")}</Label>
                                <Input
                                  value={question.text}
                                  disabled={!editable}
                                  onChange={(event) =>
                                    patchQuestion(index, qIndex, { text: event.target.value })
                                  }
                                />
                              </div>
                            </div>

                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <div>
                                <Label>{t("Question (Arabic)", "السؤال (عربي)")}</Label>
                                <Input
                                  value={question.textAr}
                                  dir="rtl"
                                  disabled={!editable}
                                  onChange={(event) =>
                                    patchQuestion(index, qIndex, { textAr: event.target.value })
                                  }
                                />
                              </div>
                              <div>
                                <Label>{t("Explanation shown after answering", "التفسير بعد الإجابة")}</Label>
                                <Input
                                  value={question.explanation}
                                  disabled={!editable}
                                  onChange={(event) =>
                                    patchQuestion(index, qIndex, { explanation: event.target.value })
                                  }
                                />
                              </div>
                            </div>

                            <div className="mt-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                  {t("Answers", "الإجابات")}
                                </span>
                                {editable && (
                                  <button
                                    onClick={() =>
                                      patchQuestion(index, qIndex, {
                                        answers: [...question.answers, blankAnswer()],
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-ember hover:underline"
                                  >
                                    <CirclePlus className="h-3 w-3" />
                                    {t("Answer", "إجابة")}
                                  </button>
                                )}
                              </div>

                              {question.answers.map((answer, aIndex) => (
                                <div
                                  key={aIndex}
                                  className="rounded-lg border border-line-soft bg-black/20 p-2.5"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold text-slate-500">#{aIndex + 1}</span>
                                    <div className="grid flex-1 gap-2 sm:grid-cols-2">
                                      <Input
                                        value={answer.text}
                                        disabled={!editable}
                                        placeholder={t("Answer (English)", "الإجابة (إنجليزي)")}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, { text: event.target.value })
                                        }
                                      />
                                      <Input
                                        value={answer.textAr}
                                        dir="rtl"
                                        disabled={!editable}
                                        placeholder={t("Answer (Arabic)", "الإجابة (عربي)")}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, { textAr: event.target.value })
                                        }
                                      />
                                    </div>
                                    {editable && question.answers.length > 2 && (
                                      <button
                                        onClick={() =>
                                          patchQuestion(index, qIndex, {
                                            answers: question.answers.filter((_, position) => position !== aIndex),
                                          })
                                        }
                                        className="text-slate-600 hover:text-rose"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                                    <label className="inline-flex items-center gap-1.5">
                                      <input
                                        type="checkbox"
                                        checked={answer.isCorrect}
                                        disabled={!editable}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, {
                                            isCorrect: event.target.checked,
                                          })
                                        }
                                        className="accent-[#34d399]"
                                      />
                                      {t("Correct", "صحيحة")}
                                    </label>
                                    <label className="inline-flex items-center gap-1.5">
                                      <input
                                        type="checkbox"
                                        checked={answer.isUnsafe}
                                        disabled={!editable}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, {
                                            isUnsafe: event.target.checked,
                                          })
                                        }
                                        className="accent-[#fb7185]"
                                      />
                                      {t("Unsafe", "غير آمنة")}
                                    </label>
                                    <label className="inline-flex items-center gap-1.5">
                                      <input
                                        type="checkbox"
                                        checked={answer.isCritical}
                                        disabled={!editable}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, {
                                            isCritical: event.target.checked,
                                          })
                                        }
                                        className="accent-[#fb7185]"
                                      />
                                      {t("Critical", "حرجة")}
                                    </label>
                                    <label className="inline-flex items-center gap-1.5">
                                      {t("Score", "النقاط")}
                                      <input
                                        type="number"
                                        value={answer.scoreDelta}
                                        disabled={!editable}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, {
                                            scoreDelta: Number(event.target.value),
                                          })
                                        }
                                        className="w-16 rounded border border-line bg-[#0a1120] px-1.5 py-0.5 text-center text-[11px] text-slate-200"
                                      />
                                    </label>
                                    <label className="inline-flex items-center gap-1.5">
                                      {t("Go to", "ينتقل إلى")}
                                      <select
                                        value={answer.nextStageKey ?? ""}
                                        disabled={!editable}
                                        onChange={(event) =>
                                          patchAnswer(index, qIndex, aIndex, {
                                            nextStageKey: event.target.value || null,
                                          })
                                        }
                                        className="rounded border border-line bg-[#0a1120] px-1.5 py-0.5 text-[11px] text-slate-200"
                                      >
                                        <option value="">{t("Auto", "تلقائي")}</option>
                                        {keys.map((key) => (
                                          <option key={key} value={key}>
                                            {key}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  </div>

                                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                    <Input
                                      value={answer.consequence}
                                      disabled={!editable}
                                      placeholder={t("Consequence (English)", "النتيجة (إنجليزي)")}
                                      onChange={(event) =>
                                        patchAnswer(index, qIndex, aIndex, { consequence: event.target.value })
                                      }
                                    />
                                    <Input
                                      value={answer.consequenceAr}
                                      dir="rtl"
                                      disabled={!editable}
                                      placeholder={t("Consequence (Arabic)", "النتيجة (عربي)")}
                                      onChange={(event) =>
                                        patchAnswer(index, qIndex, aIndex, { consequenceAr: event.target.value })
                                      }
                                    />
                                  </div>

                                  <div className="mt-2">
                                    <MediaPicker
                                      label={t("Outcome video", "فيديو النتيجة")}
                                      value={answer.outcomeMediaId}
                                      onChange={(value) =>
                                        patchAnswer(index, qIndex, aIndex, { outcomeMediaId: value })
                                      }
                                      items={media}
                                      types={["VIDEO"]}
                                      disabled={!editable}
                                      onUpload={uploadToLibrary}
                                      accept="video/*"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {editable && (
            <Button variant="outline" className="w-full" onClick={addStage}>
              <CirclePlus className="h-4 w-4" />
              {t("Add another stage", "إضافة مرحلة أخرى")}
            </Button>
          )}
        </div>
      </div>

      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line-soft bg-ink/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-end gap-2">
            <span className="me-auto hidden text-[11px] text-slate-500 sm:inline">
              {t(
                "Answers, critical flags and branch targets are stored server-side only.",
                "الإجابات وعلامات الخطورة ومسارات التفرع تُحفظ على الخادم فقط.",
              )}
            </span>
            <Button onClick={save} loading={busy === "save"}>
              <Save className="h-4 w-4" />
              {t("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
