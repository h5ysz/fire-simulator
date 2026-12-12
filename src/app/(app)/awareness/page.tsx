"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  BookOpenCheck,
  Droplets,
  Flame,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wind,
} from "lucide-react";
import { Badge, Card, SectionTitle } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

const FIRE_CLASSES = [
  {
    code: "A",
    en: "Ordinary combustibles",
    ar: "مواد صلبة قابلة للاحتراق",
    examples: { en: "Wood, paper, textiles, rubbish", ar: "خشب، ورق، أقمشة، نفايات" },
    agent: { en: "Water, foam, ABC powder", ar: "ماء، رغوة، مسحوق ABC" },
    tone: "mint" as const,
    icon: BookOpenCheck,
  },
  {
    code: "B",
    en: "Flammable liquids",
    ar: "سوائل قابلة للاشتعال",
    examples: { en: "Petrol, diesel, solvents, paint", ar: "بنزين، ديزل، مذيبات، دهان" },
    agent: { en: "Foam, CO₂, dry powder", ar: "رغوة، ثاني أكسيد الكربون، مسحوق جاف" },
    tone: "amber" as const,
    icon: Droplets,
  },
  {
    code: "C",
    en: "Flammable gases",
    ar: "غازات قابلة للاشتعال",
    examples: { en: "LPG, methane, acetylene", ar: "غاز مسال، ميثان، أسيتيلين" },
    agent: { en: "Isolate the gas, dry powder", ar: "عزل الغاز، مسحوق جاف" },
    tone: "sky" as const,
    icon: Wind,
  },
  {
    code: "K",
    en: "Cooking oils and fats",
    ar: "زيوت وشحوم الطهي",
    examples: { en: "Deep fryers, kitchen oil", ar: "قلايات عميقة، زيت مطبخ" },
    agent: { en: "Wet chemical — never water", ar: "كيميائي رطب — ممنوع الماء" },
    tone: "rose" as const,
    icon: Flame,
  },
  {
    code: "E",
    en: "Electrical equipment",
    ar: "معدات كهربائية",
    examples: { en: "Panels, transformers, motors", ar: "لوحات، محوّلات، محركات" },
    agent: { en: "Isolate power, CO₂, clean agent", ar: "فصل الكهرباء، CO₂، عامل نظيف" },
    tone: "violet" as const,
    icon: Sparkles,
  },
];

const EXTINGUISHERS = [
  {
    en: "Water",
    ar: "الماء",
    best: { en: "Class A only", ar: "فئة A فقط" },
    caution: { en: "Conducts electricity — never on live equipment or cooking oil.", ar: "موصل للكهرباء — ممنوع على المعدات الحية أو زيت الطهي." },
    tone: "sky" as const,
  },
  {
    en: "Foam",
    ar: "الرغوة",
    best: { en: "Class A and B", ar: "فئتا A و B" },
    caution: { en: "Do not use on live electrical equipment.", ar: "لا تُستخدم على معدات كهربائية حية." },
    tone: "mint" as const,
  },
  {
    en: "CO₂",
    ar: "ثاني أكسيد الكربون",
    best: { en: "Electrical and Class B", ar: "الكهرباء وفئة B" },
    caution: { en: "Short discharge, asphyxiation risk in small rooms, hold the horn carefully.", ar: "مدة قصيرة، خطر اختناق في الغرف الصغيرة، أمسك البوق بحذر." },
    tone: "violet" as const,
  },
  {
    en: "Dry powder (ABC)",
    ar: "المسحوق الجاف (ABC)",
    best: { en: "A, B, C and electrical", ar: "A و B و C والكهرباء" },
    caution: { en: "Leaves residue that damages electronics; may reduce visibility.", ar: "يترك بقايا تضر الإلكترونيات؛ قد يقلل الرؤية." },
    tone: "amber" as const,
  },
  {
    en: "Wet chemical",
    ar: "الكيميائي الرطب",
    best: { en: "Class K cooking oil", ar: "فئة K زيوت الطهي" },
    caution: { en: "Purpose-built for kitchens; not a general-purpose agent.", ar: "مخصص للمطابخ؛ ليس عام الأغراض." },
    tone: "rose" as const,
  },
];

const PASS_STEPS = [
  {
    letter: "P",
    en: "Pull the pin",
    ar: "اسحب مسمار الأمان",
    detail: { en: "Break the tamper seal and pull the pin fully before approaching.", ar: "اكسر ختم العبث واسحب المسمار كاملاً قبل الاقتراب." },
  },
  {
    letter: "A",
    en: "Aim at the base",
    ar: "وجّه نحو القاعدة",
    detail: { en: "Point the nozzle at the base of the fire, not the flames.", ar: "وجّه الفوهة نحو قاعدة النار وليس اللهب." },
  },
  {
    letter: "S",
    en: "Squeeze the handle",
    ar: "اضغط المقبض",
    detail: { en: "Squeeze steadily and keep a safe distance from the fire.", ar: "اضغط بثبات وحافظ على مسافة آمنة من النار." },
  },
  {
    letter: "S",
    en: "Sweep side to side",
    ar: "امسح جانباً إلى جانب",
    detail: { en: "Sweep across the base until the fire is out; watch for re-ignition.", ar: "امسح عبر القاعدة حتى انطفاء النار؛ راقب إعادة الاشتعال." },
  },
];

const SAFETY_RULES = [
  {
    en: "Raise the alarm and call 998 before you attempt to fight a fire.",
    ar: "أطلق الإنذار واتصل على 998 قبل محاولة مكافحة الحريق.",
  },
  {
    en: "Only fight a small, incipient fire with your escape route behind you.",
    ar: "لا تكافح إلا حريقاً صغيراً في بدايته مع بقاء طريق الهروب خلفك.",
  },
  {
    en: "Never use water on live electrical equipment or burning cooking oil.",
    ar: "لا تستخدم الماء أبداً على معدات كهربائية حية أو زيت طهي مشتعل.",
  },
  {
    en: "Isolate the power or gas supply when it is safe to reach the isolator.",
    ar: "افصل مصدر الكهرباء أو الغاز عندما يكون الوصول إلى المفتاح آمناً.",
  },
  {
    en: "If the fire grows, the room fills with smoke, or your path is blocked — evacuate immediately.",
    ar: "إذا كبر الحريق أو امتلأت الغرفة بالدخان أو أُغلق طريقك — أخلِ فوراً.",
  },
  {
    en: "After any fire, do not re-enter until the fire service declares the area safe.",
    ar: "بعد أي حريق لا تعد إلى المكان حتى تُعلن فرق الدفاع المدني أن الموقع آمن.",
  },
];

const OFFICIAL_LINKS = [
  {
    en: "Saudi Civil Defense (998)",
    ar: "الدفاع المدني السعودي (998)",
    href: "https://www.998.gov.sa/",
    note: { en: "Official emergency number and public safety guidance.", ar: "رقم الطوارئ الرسمي وإرشادات السلامة العامة." },
  },
  {
    en: "NFPA — fire safety resources",
    ar: "الجمعية الوطنية للحماية من الحرائق NFPA",
    href: "https://www.nfpa.org/",
    note: { en: "Reference material on fire classes and extinguishing agents.", ar: "مراجع عن فئات الحرائق وعوامل الإطفاء." },
  },
  {
    en: "OSHA — portable fire extinguishers",
    ar: "OSHA — طفايات الحريق المحمولة",
    href: "https://www.osha.gov/fire-extinguishers",
    note: { en: "US guidance on selection, placement and training (29 CFR 1910.157).", ar: "إرشادات أمريكية عن الاختيار والموقع والتدريب (29 CFR 1910.157)." },
  },
];

export default function AwarenessPage() {
  const { t } = useI18n();

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        title={t("Extinguisher awareness", "التوعية بالطفايات")}
        subtitle={t(
          "A quick reference for fire classes, extinguisher selection and safe first response. This page supports the practical simulation — it does not replace hands-on training.",
          "مرجع سريع لفئات الحرائق واختيار الطفاية والاستجابة الأولية الآمنة. هذه الصفحة تدعم المحاكاة العملية ولا تُغني عن التدريب العملي.",
        )}
      />

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber/30 bg-amber/8 px-4 py-3 text-sm text-amber">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="leading-6">
          {t(
            "Life safety comes first: alarm, evacuate, call 998. Fight a fire only if it is small, you are trained, and you have a clear exit.",
            "سلامة الأرواح أولاً: إنذار، إخلاء، اتصال بـ998. لا تكافح الحريق إلا إذا كان صغيراً وكنت مدرباً ولديك مخرج واضح.",
          )}
        </p>
      </div>

      <section className="mb-6">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
          <Flame className="h-4.5 w-4.5 text-ember" />
          {t("Fire classes and the right agent", "فئات الحرائق والعامل المناسب")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FIRE_CLASSES.map((fireClass) => {
            const Icon = fireClass.icon;
            return (
              <Card key={fireClass.code} className="flex flex-col p-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-ember/15 text-sm font-black text-ember">
                    {fireClass.code}
                  </span>
                  <p className="text-[13px] font-bold text-white">
                    {t(fireClass.en, fireClass.ar)}
                  </p>
                </div>
                <p className="text-[11px] leading-5 subtle">{t(fireClass.examples.en, fireClass.examples.ar)}</p>
                <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-line-soft bg-black/20 px-2.5 py-1.5 text-[11px] text-slate-300">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
                  <span>{t(fireClass.agent.en, fireClass.agent.ar)}</span>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="mb-6 grid gap-4 lg:grid-cols-5">
        <div className="panel p-5 lg:col-span-3">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
            <ShieldCheck className="h-4.5 w-4.5 text-mint" />
            {t("The PASS technique", "تقنية PASS")}
          </h2>
          <div className="space-y-2">
            {PASS_STEPS.map((step, index) => (
              <div key={`${step.letter}-${index}`} className="flex gap-3 rounded-xl border border-line-soft bg-black/15 p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ember/15 text-lg font-black text-ember">
                  {step.letter}
                </span>
                <div>
                  <p className="text-[13px] font-bold text-slate-100">{t(step.en, step.ar)}</p>
                  <p className="mt-0.5 text-[11px] leading-5 subtle">{t(step.detail.en, step.detail.ar)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-5 lg:col-span-2">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
            <Droplets className="h-4.5 w-4.5 text-sky" />
            {t("Extinguisher types", "أنواع الطفايات")}
          </h2>
          <div className="space-y-2">
            {EXTINGUISHERS.map((item) => (
              <div key={item.en} className="rounded-xl border border-line-soft bg-black/15 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-100">{t(item.en, item.ar)}</p>
                  <Badge tone={item.tone}>{t(item.best.en, item.best.ar)}</Badge>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-slate-400">{t(item.caution.en, item.caution.ar)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mb-6 panel p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
          <ShieldAlert className="h-4.5 w-4.5 text-rose" />
          {t("Six rules before you act", "ست قواعد قبل التصرف")}
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {SAFETY_RULES.map((rule, index) => (
            <div key={index} className="flex gap-2 rounded-lg border border-line-soft bg-black/15 px-3 py-2 text-[11px] leading-5 text-slate-300">
              <span className="font-bold text-ember">{index + 1}.</span>
              <span>{t(rule.en, rule.ar)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-white">
          <Info className="h-4.5 w-4.5 text-sky" />
          {t("Official references", "مراجع رسمية")}
        </h2>
        <p className="mb-3 text-[11px] subtle">
          {t(
            "External links open in a new tab. Always follow your site's emergency plan and local regulations.",
            "الروابط الخارجية تُفتح في تبويب جديد. اتبع دائماً خطة الطوارئ في موقعك واللوائح المحلية.",
          )}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {OFFICIAL_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer noopener"
              className="group rounded-xl border border-line-soft bg-black/15 p-3 transition-colors hover:border-ember/40"
            >
              <p className="flex items-center gap-1 text-[12px] font-bold text-slate-100 group-hover:text-white">
                {t(link.en, link.ar)}
                <ArrowUpRight className="h-3 w-3 text-slate-500 group-hover:text-ember" />
              </p>
              <p className="mt-1 text-[10px] leading-4 text-slate-400">{t(link.note.en, link.note.ar)}</p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
