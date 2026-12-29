"use client";

import { useState } from "react";
import { cn } from "~/lib/utils";
import { Check, Crown, Anchor, Swords } from "lucide-react";
import { Button } from "~/components/ui/button";

const plans = [
  {
    name: "Starter",
    icon: Anchor,
    price: { monthly: 0, annual: 0 },
    description: "Perfect for getting started with your first forms",
    cta: "Get Started",
    popular: false,
    features: [
      "5 Forms",
      "100 Responses per form",
      "Basic Analytics",
      "Community Support",
      "Standard Themes",
      "AxeForm Branding",
    ],
  },
  {
    name: "Professional",
    icon: Swords,
    price: { monthly: 19, annual: 15 },
    description: "For teams ready to scale their workflows",
    cta: "Upgrade Now",
    popular: true,
    features: [
      "Unlimited Forms",
      "10,000 Responses per form",
      "Advanced Analytics",
      "CSV Export",
      "Custom Themes",
      "Priority Support",
      "QR Code Sharing",
      "Password Protection",
      "No AxeForm Branding",
    ],
  },
  {
    name: "Enterprise",
    icon: Crown,
    price: { monthly: 49, annual: 39 },
    description: "Full control with enterprise-grade features",
    cta: "Contact Sales",
    popular: false,
    features: [
      "Everything in Professional",
      "API Access",
      "Custom Branding",
      "Team Collaboration",
      "White-label Forms",
      "Dedicated Support",
      "Conditional Logic",
      "Webhooks & Integrations",
      "99.9% SLA Uptime",
    ],
  },
];

export function PricingSection() {
  const [isAnnual, setIsAnnual] = useState(false);

  return (
    <section id="pricing" className="relative py-24 px-6 md:px-12 bg-slate-50">
      {/* Section Header */}
      <div className="max-w-7xl mx-auto text-center mb-16">
        <h2 className="font-sans text-4xl md:text-5xl text-slate-800 mb-4">
          Choose Your <span className="text-slate-950">Plan</span>
        </h2>
        <p className="text-slate-800/60 text-lg max-w-2xl mx-auto">
          Every growing team needs the right tools. Pick the plan that matches your ambitions.
        </p>

        {/* Billing Toggle */}
        <div className="flex items-center justify-center gap-4 mt-8">
          <span
            className={cn(
              "text-sm font-medium transition-colors",
              !isAnnual ? "text-slate-800" : "text-slate-800/40",
            )}
          >
            Monthly
          </span>
          <button
            onClick={() => setIsAnnual(!isAnnual)}
            className={cn(
              "relative w-14 h-7 rounded-full transition-all duration-300",
              isAnnual ? "bg-blue-600 shadow-[0_0_15px_rgba(196,30,58,0.4)]" : "bg-slate-200",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-slate-100 transition-transform duration-300",
                isAnnual && "translate-x-7",
              )}
            />
          </button>
          <span
            className={cn(
              "text-sm font-medium transition-colors",
              isAnnual ? "text-slate-800" : "text-slate-800/40",
            )}
          >
            Annual
          </span>
          {isAnnual && (
            <span className="ml-2 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-600/20 text-emerald-600 border border-emerald-600/30">
              Save 20%
            </span>
          )}
        </div>
      </div>

      {/* Pricing Cards */}
      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
        {plans.map((plan) => {
          const Icon = plan.icon;
          const price = isAnnual ? plan.price.annual : plan.price.monthly;

          return (
            <div
              key={plan.name}
              className={cn(
                "relative rounded-2xl p-8 flex flex-col transition-all duration-500",
                plan.popular
                  ? "bg-gradient-to-b from-white via-white to-slate-50 border-2 border-blue-600/50 scale-[1.02] md:scale-105 shadow-[0_0_40px_rgba(201,168,76,0.15)]"
                  : "bg-white/80 border border-slate-200/50 hover:border-slate-400/50",
              )}
            >
              {/* Popular Badge */}
              {plan.popular && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                  <div className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-blue-600 to-blue-700 text-slate-50 text-xs font-bold uppercase tracking-wider shadow-lg">
                    <Crown className="w-3.5 h-3.5" />
                    Most Popular
                  </div>
                </div>
              )}

              {/* Plan Icon & Name */}
              <div className="flex items-center gap-3 mb-4">
                <div
                  className={cn(
                    "w-12 h-12 rounded-xl flex items-center justify-center",
                    plan.popular
                      ? "bg-blue-600/20 text-blue-600"
                      : "bg-slate-200/50 text-slate-800/70",
                  )}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="font-sans text-xl text-slate-800">{plan.name}</h3>
              </div>

              {/* Description */}
              <p className="text-slate-800/50 text-sm mb-6">{plan.description}</p>

              {/* Price */}
              <div className="mb-8">
                <div className="flex items-baseline gap-1">
                  <span className="text-5xl font-bold text-slate-800 font-sans">${price}</span>
                  {price > 0 && <span className="text-slate-800/40 text-sm">/month</span>}
                </div>
                {price === 0 && <span className="text-slate-800/40 text-sm">Free forever</span>}
                {isAnnual && price > 0 && (
                  <p className="text-emerald-600/70 text-xs mt-1">Billed ${price * 12}/year</p>
                )}
              </div>

              {/* CTA Button */}
              <Button
                className={cn(
                  "w-full py-6 rounded-xl text-base font-semibold mb-8 transition-all duration-300",
                  plan.popular
                    ? "workspace-primary hover:shadow-[0_0_30px_rgba(196,30,58,0.4)]"
                    : "workspace-primary-outline",
                )}
              >
                {plan.cta}
              </Button>

              {/* Features */}
              <ul className="space-y-3 flex-1">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3">
                    <Check
                      className={cn(
                        "w-4 h-4 mt-0.5 shrink-0",
                        plan.popular ? "text-blue-600" : "text-emerald-600/70",
                      )}
                    />
                    <span className="text-sm text-slate-800/70">{feature}</span>
                  </li>
                ))}
              </ul>

              {/* Decorative swirl for popular plan */}
              {plan.popular && (
                <div className="absolute -bottom-2 -right-2 w-24 h-24 fruit-swirl-subtle rounded-full opacity-30 blur-xl" />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
