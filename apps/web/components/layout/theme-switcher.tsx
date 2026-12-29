"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun, Monitor } from "lucide-react";

export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const value = mounted ? theme || "dark" : "dark";
  const Icon = value === "dark" ? Moon : value === "light" ? Sun : Monitor;
  return (
    <label className={`theme-switcher ${className}`}>
      <Icon size={15} aria-hidden="true" />
      <span className="sr-only">Website appearance</span>
      <select
        aria-label="Website appearance"
        value={value}
        disabled={!mounted}
        onChange={(event) => setTheme(event.target.value)}
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </select>
    </label>
  );
}
