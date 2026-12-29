import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Layers2,
  Palette,
  Sparkles,
} from "lucide-react";
import { ThemeCatalog } from "~/components/landing/theme-catalog";
import { ThemeSwitcher } from "~/components/layout/theme-switcher";

const features = [
  {
    icon: Sparkles,
    title: "Draft with AI",
    description: "Describe what you need and get a draft you can edit question by question.",
  },
  {
    icon: Palette,
    title: "Make it yours",
    description: "Add your logo, colours, and typography. Preview the form on desktop and mobile.",
  },
  {
    icon: ChartNoAxesColumnIncreasing,
    title: "Collect responses",
    description: "Publish a link, track submissions, and export responses when you need them.",
  },
];

export default function LandingPage() {
  return (
    <div className="marketing-site professional-ui midnight-home">
      <header className="console-marketing-header">
        <div className="console-marketing-width">
          <Link href="/" className="console-brand" aria-label="AxeForm homepage">
            <span className="workspace-logo">
              <Layers2 size={20} aria-hidden="true" />
            </span>
            AxeForm
          </Link>
          <nav aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#themes">Themes</a>
            <Link href="/explore">Explore</Link>
          </nav>
          <div className="console-marketing-actions">
            <ThemeSwitcher />
            <Link href="/dashboard" className="console-button console-primary">
              Open workspace <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="console-marketing-width">
        <section className="console-hero" aria-labelledby="hero-title">
          <div className="console-hero-copy">
            <h1 id="hero-title">
              Build, publish,
              <br />
              and track forms.
            </h1>
            <p>
              Draft questions with AI, preview what respondents will see, and manage submissions
              from one workspace.
            </p>
            <div className="console-hero-actions">
              <Link
                href="/dashboard?create=true&ai=true"
                className="console-button console-primary"
              >
                <Sparkles size={16} /> Create with AI
              </Link>
              <Link href="/demo" className="console-button">
                <ArrowUpRight size={16} /> See an example
              </Link>
            </div>
          </div>
          <div className="console-hero-stage console-grid-surface">
            <div className="console-hero-outline" aria-hidden="true" />
            <div className="console-hero-outline console-hero-outline-offset" aria-hidden="true" />
            <article className="console-example" aria-label="Example workshop form">
              <header>
                <span className="console-icon">
                  <CalendarDays size={18} aria-hidden="true" />
                </span>
                Northstar Studio
              </header>
              <div className="console-example-body">
                <div className="console-example-progress">
                  <span>Question 1 of 3</span>
                  <span>33%</span>
                </div>
                <div className="console-example-track" aria-hidden="true">
                  <i />
                </div>
                <h2>Design Workshop</h2>
                <p>Reserve a seat for our hands-on printmaking session.</p>
                <div className="console-example-field" aria-hidden="true">
                  <strong>Full name</strong>
                  <span>Your name</span>
                </div>
                <div className="console-example-actions">
                  <span>3 questions · 1 minute</span>
                  <Link href="/demo" className="console-button console-primary">
                    Try the form <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section className="console-features" id="features" aria-label="AxeForm features">
          {features.map(({ icon: Icon, title, description }) => (
            <article key={title}>
              <span className="console-icon">
                <Icon size={21} aria-hidden="true" />
              </span>
              <div>
                <h2>{title}</h2>
                <p>{description}</p>
              </div>
            </article>
          ))}
        </section>

        <section id="themes" className="console-home-themes">
          <div className="console-heading">
            <div>
              <h2>Form themes</h2>
              <p>Choose a starting point or build your own design.</p>
            </div>
            <Link href="/dashboard/themes" className="console-button">
              Browse themes <ArrowRight size={16} />
            </Link>
          </div>
          <ThemeCatalog />
        </section>
      </main>
      <footer className="console-marketing-footer console-marketing-width">
        <Link href="/" className="console-brand">
          <span className="workspace-logo">
            <Layers2 size={19} aria-hidden="true" />
          </span>
          AxeForm
        </Link>
        <nav aria-label="Footer navigation">
          <Link href="/explore">Explore forms</Link>
          <Link href="/dashboard">
            Workspace <ArrowUpRight size={14} />
          </Link>
        </nav>
      </footer>
    </div>
  );
}
