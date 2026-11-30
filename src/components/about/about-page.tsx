import { Link } from "@tanstack/react-router";
import {
  ArrowRight, BarChart3, Brain, Building2, CircleDollarSign, Compass, LineChart, Megaphone,
  MessageSquareText, ShieldCheck, Signal, Sparkles, TrendingUp, Users, AlertTriangle, ListChecks,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (setShown(true), io.disconnect())),
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} data-shown={shown} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return (
    <p className={`font-mono text-xs uppercase tracking-[0.2em] ${dark ? "text-signal" : "text-brand-mid"}`}>{children}</p>
  );
}

function Status({ live }: { live: boolean }) {
  return live ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-signal/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-signal">
      <span className="h-1.5 w-1.5 rounded-full bg-signal" /> Live
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-navy-muted/30 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-navy-muted">
      Planned
    </span>
  );
}

function IllustrativeTag({ dark }: { dark?: boolean }) {
  return (
    <span className={`inline-flex rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-wider ${dark ? "bg-navy-foreground/10 text-navy-muted" : "bg-muted text-muted-foreground"}`}>
      Illustrative — hypothetical data
    </span>
  );
}

function HeroVisual() {
  const nodes: Array<[number, number]> = [[60, 70], [150, 40], [250, 90], [330, 50], [90, 170], [200, 160], [310, 190], [140, 250], [260, 260], [360, 130]];
  const links: Array<[number, number]> = [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 2], [5, 6], [6, 9], [3, 9], [4, 7], [7, 8], [8, 6], [5, 8], [1, 5]];
  return (
    <svg viewBox="0 0 420 320" className="h-auto w-full" role="img" aria-label="Abstract network of connected data points rising into a growth trend">
      <defs>
        <linearGradient id="hero-line" x1="0" x2="1">
          <stop offset="0" stopColor="var(--clarity-primary-mid)" />
          <stop offset="1" stopColor="var(--clarity-signal)" />
        </linearGradient>
        <radialGradient id="hero-glow"><stop offset="0" stopColor="var(--clarity-signal)" stopOpacity="0.35" /><stop offset="1" stopColor="var(--clarity-signal)" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="210" cy="160" r="150" fill="url(#hero-glow)" />
      {links.map(([a, b], i) => (
        <line key={i} x1={nodes[a]![0]} y1={nodes[a]![1]} x2={nodes[b]![0]} y2={nodes[b]![1]} stroke="var(--clarity-navy-muted)" strokeOpacity="0.35" strokeWidth="1" className={i % 3 === 0 ? "flow-dash" : ""} />
      ))}
      {nodes.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 5 ? 7 : 4} fill={i === 5 ? "var(--clarity-signal)" : "var(--clarity-navy-foreground)"} fillOpacity={i === 5 ? 1 : 0.8} />
      ))}
      <polyline points="30,300 110,282 180,288 250,250 320,226 400,180" fill="none" stroke="url(#hero-line)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="400" cy="180" r="5" fill="var(--clarity-signal)" />
    </svg>
  );
}

function ConvergeVisual() {
  const sources = ["Marketing", "Web analytics", "Sales CRM", "Resident mgmt", "Financials", "Call tracking", "Reputation", "Spreadsheets"];
  return (
    <svg viewBox="0 0 460 340" className="h-auto w-full" role="img" aria-label="Eight separate data sources converging into Clarity IQ">
      {sources.map((s, i) => {
        const y = 24 + i * 40;
        return (
          <g key={s}>
            <rect x="0" y={y - 14} width="128" height="28" rx="6" fill="var(--clarity-primary-soft)" stroke="var(--clarity-border)" />
            <text x="64" y={y + 4} textAnchor="middle" fontSize="11" fill="var(--clarity-primary-dark)">{s}</text>
            <path d={`M128 ${y} C 230 ${y}, 250 170, 330 170`} fill="none" stroke="var(--clarity-primary-mid)" strokeOpacity="0.45" strokeWidth="1.25" className="flow-dash" />
          </g>
        );
      })}
      <rect x="330" y="128" width="128" height="84" rx="14" fill="var(--clarity-navy)" />
      <text x="394" y="166" textAnchor="middle" fontSize="15" fontWeight="600" fill="var(--clarity-navy-foreground)">Clarity IQ</text>
      <text x="394" y="186" textAnchor="middle" fontSize="10" fill="var(--clarity-signal)">one connected view</text>
    </svg>
  );
}

const SOURCES: Array<[string, string, boolean]> = [
  ["Google", "Analytics, Search Console, Ads", true],
  ["Google Business Profile", "Local listings", false],
  ["Sales CRM", "WelcomeHome", true],
  ["Lead engagement", "Further", true],
  ["Resident management", "ALIS and Yardi", false],
  ["Financial systems", "Revenue and expenses", false],
  ["Additional sources", "Calls, reviews, listings", false],
];
const CAPS: Array<[string, boolean]> = [
  ["Data normalization", true], ["Community mapping", true], ["Standardized metric calculations", true],
  ["Data validation", true], ["Predictive analytics", false], ["AI-powered interpretation", false],
];
const AUDIENCES: Array<[string, string, typeof Users]> = [
  ["Executive leadership", "Portfolio performance", Building2],
  ["Marketing teams", "ROI and attribution", Megaphone],
  ["Sales teams", "Pipeline and conversions", Users],
  ["Operations teams", "Occupancy and forecasting", LineChart],
];

function Architecture() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto_1.1fr_auto_1fr] lg:items-center">
      <Reveal className="rounded-2xl border border-navy-foreground/10 bg-navy-foreground/5 p-5">
        <p className="mb-4 font-mono text-xs uppercase tracking-wider text-navy-muted">Layer 1 · Data sources</p>
        <ul className="space-y-3">
          {SOURCES.map(([n, d, live]) => (
            <li key={n} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <div className="min-w-0"><p className="text-sm font-medium text-navy-foreground">{n}</p><p className="truncate text-xs text-navy-muted">{d}</p></div>
              <Status live={live} />
            </li>
          ))}
        </ul>
      </Reveal>
      <FlowArrow />
      <Reveal delay={150} className="relative rounded-2xl border border-signal/40 bg-linear-to-b from-brand/40 to-navy-deep p-6 shadow-[0_0_60px_-20px_var(--clarity-signal)]">
        <p className="mb-1 font-mono text-xs uppercase tracking-wider text-signal">Layer 2</p>
        <p className="font-display text-2xl font-semibold text-navy-foreground">Clarity IQ</p>
        <p className="mb-5 text-sm text-navy-muted">The senior living intelligence layer</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {CAPS.map(([c, live]) => (
            <li key={c} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-navy-foreground/5 px-3 py-2">
              <span className="min-w-0 text-sm text-navy-foreground">{c}</span><Status live={live} />
            </li>
          ))}
        </ul>
      </Reveal>
      <FlowArrow />
      <Reveal delay={300} className="rounded-2xl border border-navy-foreground/10 bg-navy-foreground/5 p-5">
        <p className="mb-4 font-mono text-xs uppercase tracking-wider text-navy-muted">Layer 3 · Actionable intelligence</p>
        <ul className="space-y-4">
          {AUDIENCES.map(([n, d, Icon]) => (
            <li key={n} className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-signal/15 text-signal"><Icon className="h-4 w-4" /></span>
              <div className="min-w-0"><p className="text-sm font-medium text-navy-foreground">{n}</p><p className="text-xs text-navy-muted">{d}</p></div>
            </li>
          ))}
        </ul>
      </Reveal>
    </div>
  );
}

function FlowArrow() {
  return (
    <svg viewBox="0 0 60 24" className="mx-auto h-6 w-14 rotate-90 lg:rotate-0" aria-hidden="true">
      <line x1="2" y1="12" x2="50" y2="12" stroke="var(--clarity-signal)" strokeWidth="2" className="flow-dash" />
      <path d="M48 6 L58 12 L48 18" fill="none" stroke="var(--clarity-signal)" strokeWidth="2" />
    </svg>
  );
}

const FUNNEL: Array<[string, string, number]> = [
  ["Visibility", "100,000 impressions", 100], ["Website traffic", "8,000 visitors", 86], ["Inquiries", "320 inquiries", 72],
  ["Qualified leads", "180 prospects", 60], ["Tours", "95 tours", 48], ["Move-ins", "24 move-ins", 37], ["Revenue", "Business outcomes", 28],
];

const QUESTIONS = [
  "Why is a particular community struggling with occupancy?",
  "Is it a marketing challenge or a sales conversion challenge?",
  "Are we generating enough qualified inquiries?",
  "Which marketing channels contribute to move-ins?",
  "Which communities are spending too much to acquire residents?",
  "Where should marketing budgets be allocated?",
  "What could occupancy look like in 30, 60 or 90 days?",
];

const PILLARS: Array<[string, string, string, typeof Users]> = [
  ["Executive Intelligence", "A comprehensive view of portfolio health.", "Occupancy, net move-ins, revenue, goals, performance trends, community comparisons and executive flash reports.", Compass],
  ["Marketing Intelligence", "Understand which marketing activities drive business outcomes.", "SEO, AEO, website traffic, paid media, local search, attribution, reputation and marketing ROI.", Megaphone],
  ["Sales Intelligence", "Understand how prospects move through the sales journey.", "Inquiries, qualification, tours, conversion rates, response times, lead sources and sales performance.", BarChart3],
  ["Occupancy Intelligence", "Understand current and future community performance.", "Move-ins, move-outs, net growth, unit availability, occupancy forecasting and budget variance.", Building2],
  ["Financial Intelligence", "Connect operational performance to financial outcomes.", "Revenue, acquisition costs, marketing budgets, revenue per occupied unit and profitability metrics.", CircleDollarSign],
  ["AI Intelligence", "Transform information into actionable intelligence.", "Anomaly detection, root-cause exploration, proactive alerts, forecasting and conversational data exploration.", Brain],
];

const BRIEF: Array<[string, string, typeof Users, string]> = [
  ["Positive trends", "Organic inquiries increased by 18% across the portfolio, with one community demonstrating particularly strong growth in local search visibility.", TrendingUp, "text-success"],
  ["Needs attention", "Website traffic increased by 24% at one community, but inquiry volume remained flat. Evaluate website conversion rates and lead capture performance.", AlertTriangle, "text-warning"],
  ["Performance risk", "Another community has fewer scheduled tours than may be needed to reach its projected move-in goal next month.", Signal, "text-destructive"],
  ["Recommended actions", "Review underperforming advertising campaigns, investigate inquiry-to-tour conversion rates and prioritize communities at risk of missing occupancy targets.", ListChecks, "text-brand-mid"],
];

const CHAT = [
  "Which communities need my attention this week?",
  "Why did occupancy decline last month?",
  "Are we generating enough leads to meet our move-in goals?",
  "Where should I increase or decrease marketing spending?",
  "Compare this community's performance to the rest of the portfolio.",
];

function SignInButton({ dark }: { dark?: boolean }) {
  return (
    <Link to="/auth" className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium transition-colors ${dark ? "bg-navy-foreground text-navy hover:bg-navy-foreground/90" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}>
      Sign in <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

export function AboutPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="absolute inset-x-0 top-0 z-10">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5" aria-label="Main">
          <Link to="/" className="flex items-center gap-2 text-navy-foreground">
            <Signal className="h-5 w-5 text-signal" /><span className="font-display font-semibold">Clarity IQ</span>
          </Link>
          <Link to="/auth" className="text-sm text-navy-muted hover:text-navy-foreground">Sign in</Link>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-navy-deep pt-28 pb-20 text-navy-foreground sm:pt-36 sm:pb-28">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--clarity-primary-dark),transparent_60%)] opacity-70" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-[1.1fr_1fr]">
            <Reveal>
              <Eyebrow dark>Purpose-built for senior living</Eyebrow>
              <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                Connected data. Clearer insights. <span className="text-signal">Better decisions.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-navy-muted">
                Clarity IQ brings marketing, sales, occupancy and business performance together into one intelligent platform designed specifically for senior living operators.
              </p>
              <p className="mt-4 max-w-xl text-navy-muted">
                By connecting fragmented data sources and transforming information into meaningful insights, Clarity IQ helps organizations better understand performance, identify opportunities and make more informed decisions.
              </p>
              <div className="mt-8"><SignInButton dark /></div>
            </Reveal>
            <Reveal delay={200}><HeroVisual /></Reveal>
          </div>
        </section>

        {/* Challenge */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-2">
            <Reveal>
              <Eyebrow>The challenge</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Your data tells a story. But it's scattered across different systems.</h2>
              <p className="mt-6 text-muted-foreground">Senior living operators rely on multiple platforms to understand their business. Marketing platforms, website analytics, sales CRMs, resident management systems, financial systems, call tracking, reputation management and spreadsheets all tell part of the story.</p>
              <p className="mt-4 font-medium">Yet very few systems connect the entire story.</p>
              <p className="mt-4 text-muted-foreground">Clarity IQ is designed to bridge that gap, bringing disparate information together to create a clearer, more comprehensive understanding of organizational performance.</p>
            </Reveal>
            <Reveal delay={150}><ConvergeVisual /></Reveal>
          </div>
        </section>

        {/* Architecture */}
        <section className="bg-navy py-20 text-navy-foreground sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal className="max-w-3xl">
              <Eyebrow dark>The intelligence layer</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">One intelligence layer. A more complete picture.</h2>
              <p className="mt-6 text-navy-muted">Clarity IQ is designed to sit above the systems senior living operators already use, connecting information across departments without requiring organizations to replace their existing technology.</p>
            </Reveal>
            <div className="mt-12"><Architecture /></div>
            <p className="mt-6 text-xs text-navy-muted"><span className="text-signal">Live</span> marks integrations and capabilities in use today. <span className="text-navy-foreground">Planned</span> marks future opportunities on the roadmap.</p>
          </div>
        </section>

        {/* Journey */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal className="max-w-3xl">
              <Eyebrow>The performance journey</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">From first impression to move-in.</h2>
              <p className="mt-6 text-muted-foreground">Marketing, sales and occupancy are often measured independently. Clarity IQ is designed to connect them, helping senior living operators understand how each stage of the customer journey contributes to overall business performance.</p>
            </Reveal>
            <Reveal delay={100} className="mt-10 rounded-2xl border bg-card p-6 sm:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Performance journey</p><IllustrativeTag />
              </div>
              <ol className="space-y-2.5">
                {FUNNEL.map(([stage, metric, w], i) => (
                  <li key={stage} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                    <span className="text-sm text-muted-foreground">{stage}</span>
                    <div className="h-10 rounded-lg bg-muted/60">
                      <div className="flex h-full items-center rounded-lg px-3 text-sm font-medium text-primary-foreground" style={{ width: `${w}%`, background: `color-mix(in oklab, var(--clarity-primary-dark) ${100 - i * 10}%, var(--clarity-signal))` }}>
                        <span className="truncate">{metric}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-5 text-xs text-muted-foreground">Stages show the progression of the overall journey. Each stage is measured on its own and does not imply the same individual prospects move through every stage.</p>
            </Reveal>

            <div className="mt-20">
              <Reveal>
                <h3 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Go beyond traditional reporting.</h3>
                <p className="mt-3 text-muted-foreground">Clarity IQ is designed to help answer important business questions:</p>
              </Reveal>
              <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {QUESTIONS.map((q, i) => (
                  <Reveal key={q} delay={i * 60} className={i === 0 ? "lg:col-span-2" : ""}>
                    <div className="h-full rounded-xl border border-brand-border bg-brand-soft p-5">
                      <span className="font-mono text-xs text-brand-mid">Q{String(i + 1).padStart(2, "0")}</span>
                      <p className="mt-2 font-display text-lg font-medium leading-snug text-brand-dark">{q}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
              <Reveal><p className="mt-10 max-w-2xl text-lg">The goal is not simply to measure activity, but to understand how that activity contributes to meaningful business outcomes.</p></Reveal>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section className="border-t bg-brand-soft/50 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal className="max-w-3xl">
              <Eyebrow>Platform vision</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">One platform. Six intelligence pillars.</h2>
              <p className="mt-6 text-muted-foreground">Clarity IQ's vision encompasses six interconnected areas of business intelligence, creating a more comprehensive understanding of senior living performance.</p>
            </Reveal>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {PILLARS.map(([t, d, caps, Icon], i) => (
                <Reveal key={t} delay={i * 70}>
                  <article className="h-full rounded-2xl border bg-card p-6 transition-shadow hover:shadow-md">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy text-signal"><Icon className="h-5 w-5" /></span>
                    <h3 className="mt-5 font-display text-lg font-semibold">{t}</h3>
                    <p className="mt-2 text-sm font-medium text-foreground/80">{d}</p>
                    <p className="mt-3 text-sm text-muted-foreground">{caps}</p>
                  </article>
                </Reveal>
              ))}
            </div>
            <p className="mt-8 text-sm text-muted-foreground">These pillars represent the platform's overall vision, encompassing both existing and planned capabilities.</p>
          </div>
        </section>

        {/* AI */}
        <section className="bg-navy-deep py-20 text-navy-foreground sm:py-28">
          <div className="mx-auto grid max-w-6xl items-start gap-12 px-6 lg:grid-cols-[1fr_1.2fr]">
            <Reveal>
              <Eyebrow dark>Artificial intelligence</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">More than dashboards. A proactive business analyst.</h2>
              <p className="mt-6 text-navy-muted">The future of business intelligence is not simply displaying information. It is helping leaders understand what happened, why it happened and what to do next.</p>
              <p className="mt-4 text-navy-muted">Clarity IQ's AI vision is to transform validated business data into meaningful insights, identify emerging trends, surface potential risks and recommend opportunities for improvement.</p>
            </Reveal>
            <Reveal delay={150}>
              <div className="rounded-2xl border border-navy-foreground/10 bg-navy p-6 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-foreground/10 pb-4">
                  <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-signal" /><p className="font-display font-semibold">Clarity IQ — Weekly Intelligence Brief</p></div>
                  <IllustrativeTag dark />
                </div>
                <div className="mt-5 space-y-4">
                  {BRIEF.map(([t, body, Icon, tone]) => (
                    <div key={t} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl bg-navy-foreground/5 p-4">
                      <Icon className={`mt-0.5 h-4 w-4 ${tone}`} />
                      <div><p className="text-sm font-semibold">{t}</p><p className="mt-1 text-sm text-navy-muted">{body}</p></div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Conversational */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-2">
            <Reveal>
              <Eyebrow>Conversational intelligence</Eyebrow>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Ask better questions. Discover clearer answers.</h2>
              <p className="mt-6 text-muted-foreground">Clarity IQ's long-term vision is to make business intelligence more accessible through natural-language conversations grounded in validated performance data.</p>
              <div className="mt-8 rounded-xl border-l-4 border-brand bg-brand-soft p-5">
                <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-brand" /><p className="font-display font-semibold text-brand-dark">Built on trusted data.</p></div>
                <p className="mt-2 text-sm text-muted-foreground">Clarity IQ's approach to AI prioritizes validated metrics, transparent calculations and responsible data use. AI should interpret information and assist decision-making, not replace reliable data or human judgment.</p>
              </div>
            </Reveal>
            <Reveal delay={150}>
              <div className="rounded-2xl border bg-card p-5 shadow-sm" aria-label="Illustrative conversation interface (not functional)">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><MessageSquareText className="h-4 w-4 text-brand" /><p className="text-sm font-medium">Ask Clarity IQ</p></div>
                  <span className="rounded-md bg-muted px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Illustrative concept</span>
                </div>
                <ul className="space-y-3">
                  {CHAT.map((q, i) => (
                    <li key={q} className="flex justify-end">
                      <Reveal delay={i * 150} className="max-w-[85%]">
                        <p className="rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">{q}</p>
                      </Reveal>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">Ask a question about your portfolio…</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Closing */}
        <section className="relative overflow-hidden bg-navy py-20 text-center text-navy-foreground sm:py-28">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,var(--clarity-primary-dark),transparent_65%)]" />
          <Reveal className="relative mx-auto max-w-3xl px-6">
            <h2 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Clarity creates confidence.</h2>
            <p className="mt-6 text-lg text-navy-muted">When information is connected, opportunities become clearer, challenges become easier to understand and decisions become more informed.</p>
            <p className="mt-4 text-navy-muted">Clarity IQ is built around a simple vision: helping senior living operators understand their business more clearly and make better decisions for the communities and people they serve.</p>
            <div className="mt-10"><SignInButton dark /></div>
          </Reveal>
        </section>
      </main>

      <footer className="bg-navy-deep text-navy-muted">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-navy-foreground"><Signal className="h-4 w-4 text-signal" /><span className="font-display font-semibold">Clarity IQ</span><span className="text-navy-muted">· ONELIFE Marketing Performance Hub</span></div>
          <nav className="flex gap-5" aria-label="Footer">
            <Link to="/auth" className="hover:text-navy-foreground">Sign in</Link>
            <Link to="/privacy" className="hover:text-navy-foreground">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-navy-foreground">Terms of Service</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
