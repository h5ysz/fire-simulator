"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Car, CircleAlert, Clock, DoorOpen, Flame, Play, RefreshCw, UserRound } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { SceneStage } from "@/components/scene/scene-stage";

interface ScenarioOption {
  id: string;
  refNumber: string;
  code: string;
  title: string;
  titleAr: string;
  fireClass: string | null;
  difficulty: string;
  durationMinutes: number;
  coverImageUrl: string | null;
  scene: string | null;
  stageCount: number;
}

interface OpenRoom {
  id: string;
  refNumber: string;
  code: string;
  name: string;
  nameAr: string;
  description: string | null;
  descriptionAr: string | null;
  coverImageUrl: string | null;
  scenarios: ScenarioOption[];
}

interface SessionView {
  traineeName: string;
  nationalId: string;
  companyName: string | null;
  courseName: string | null;
}

const DIFFICULTY: Record<string, { en: string; ar: string }> = {
  EASY: { en: "Easy", ar: "سهل" },
  MEDIUM: { en: "Medium", ar: "متوسط" },
  HARD: { en: "Hard", ar: "صعب" },
};

export function RoomsClient({ session }: { session: SessionView }) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const [rooms, setRooms] = useState<OpenRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRooms(await api.get<OpenRoom[]>("/api/public/rooms"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load open rooms.", "تعذر تحميل الغرف المفتوحة."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function start(roomId: string, scenarioId: string) {
    setStarting(scenarioId);
    setError(null);
    try {
      const result = await api.post<{ runUrl: string }>(`/api/public/rooms/${roomId}/start`, { scenarioId });
      router.push(result.runUrl);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not start the simulation.", "تعذر بدء المحاكاة."));
      await load();
    } finally {
      setStarting(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-ember">
            {t("Choose your simulation", "اختر محاكاتك")}
          </p>
          <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">
            {t("Open rooms", "الغرف المفتوحة")}
          </h1>
          <p className="mt-2 text-sm subtle">
            {t(
              "Only rooms opened by the training coordinator are shown here. You may return and choose another room if your attempt policy allows it.",
              "تظهر هنا فقط الغرف التي فتحها منسق التدريب. يمكنك العودة واختيار غرفة أخرى وفق سياسة المحاولات.",
            )}
          </p>
        </div>
        <Button variant="secondary" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="h-4 w-4" />
          {t("Refresh", "تحديث")}
        </Button>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky/15 text-sky">
            <UserRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-white">{session.traineeName}</p>
            <p className="text-xs subtle" dir="ltr">
              {session.nationalId ? `••••${session.nationalId.slice(-4)}` : ""} · {session.companyName ?? "—"}
            </p>
            {session.courseName && <p className="mt-0.5 text-[11px] subtle">{session.courseName}</p>}
          </div>
        </div>
        <Link href="/simulate">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t("Change details", "تغيير البيانات")}
          </Button>
        </Link>
      </Card>

      {error && (
        <p className="flex items-center gap-2 rounded-xl bg-rose/10 p-3 text-sm text-rose">
          <CircleAlert className="h-4 w-4" />
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm subtle">{t("Checking open rooms…", "جارٍ التحقق من الغرف المفتوحة…")}</p>
      ) : rooms.length === 0 ? (
        <EmptyState
          title={t("No rooms are open right now", "لا توجد غرف مفتوحة حالياً")}
          hint={t(
            "The training coordinator has not opened any room yet. Please check back later.",
            "لم يفتح منسق التدريب أي غرفة بعد. يرجى المحاولة لاحقاً.",
          )}
          icon={<DoorOpen className="h-6 w-6" />}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rooms.map((room) => (
            <Card key={room.id} className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-white">{isAr ? room.nameAr : room.name}</h2>
                    <Badge tone="mint">{t("OPEN", "مفتوحة")}</Badge>
                  </div>
                  <p className="mt-1 text-xs subtle">{isAr ? room.descriptionAr ?? room.description : room.description ?? room.descriptionAr}</p>
                </div>
              </div>

              <div className="space-y-2">
                {room.scenarios.map((scenario) => {
                  const difficulty = DIFFICULTY[scenario.difficulty] ?? { en: scenario.difficulty, ar: scenario.difficulty };
                  return (
                    <div key={scenario.id} className="overflow-hidden rounded-xl border border-line-soft bg-white/[0.03] p-3">
                      <div className="relative -mx-3 -mt-3 mb-3 h-28 overflow-hidden border-b border-line-soft bg-[#080d17]">
                        <SceneStage
                          scene={scenario.scene}
                          atmosphere={scenario.code === "DEFENSIVE_DRIVING" ? "NONE" : "SMOKE_AND_FLAME"}
                          intensity={0.55}
                          image={scenario.coverImageUrl}
                          alt={isAr ? scenario.titleAr : scenario.title}
                        />
                      </div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-100">
                            {scenario.code === "DEFENSIVE_DRIVING" ? <Car className="me-1.5 inline h-4 w-4 text-amber-300" /> : <Flame className="me-1.5 inline h-4 w-4 text-ember" />}
                            {isAr ? scenario.titleAr : scenario.title}
                          </p>

                        </div>
                        <Badge tone={scenario.difficulty === "HARD" ? "rose" : scenario.difficulty === "EASY" ? "mint" : "amber"}>
                          {t(difficulty.en, difficulty.ar)}
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-[11px] subtle">
                          <Clock className="h-3.5 w-3.5" />
                          {scenario.durationMinutes} {t("min", "دقيقة")}
                        </p>
                        <Button
                          size="sm"
                          onClick={() => void start(room.id, scenario.id)}
                          loading={starting === scenario.id}
                          disabled={starting !== null}
                        >
                          <Play className="h-4 w-4" />
                          {t("Start simulation", "بدء المحاكاة")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
