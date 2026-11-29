"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot, Loader2, Sparkles, TriangleAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ConfigView {
  active: boolean;
  businessType: string;
  topics: string[];
  keywords: string[];
  locations: string[];
  wordLimit: number;
  postsPerDay: number;
  autoPublish: boolean;
  language: string;
  categoryId: string;
  lastRunAt: string | null;
  lastRunCount: number;
}

const NO_CATEGORY = "__none__";
const toLines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);

export function AiBlogClient({
  data,
}: {
  data: {
    config: ConfigView;
    categories: { id: string; name: string }[];
    aiReady: boolean;
    modelName: string;
  };
}) {
  const { config, categories, aiReady, modelName } = data;

  const [active, setActive] = useState(config.active);
  const [businessType, setBusinessType] = useState(config.businessType);
  const [topics, setTopics] = useState(config.topics.join("\n"));
  const [keywords, setKeywords] = useState(config.keywords.join("\n"));
  const [locations, setLocations] = useState(config.locations.join("\n"));
  const [wordLimit, setWordLimit] = useState(String(config.wordLimit));
  const [postsPerDay, setPostsPerDay] = useState(String(config.postsPerDay));
  const [autoPublish, setAutoPublish] = useState(config.autoPublish);
  const [language, setLanguage] = useState(config.language);
  const [categoryId, setCategoryId] = useState(config.categoryId || NO_CATEGORY);
  const [lastRunAt, setLastRunAt] = useState(config.lastRunAt);

  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  function payload() {
    return {
      active,
      businessType,
      topics: toLines(topics),
      keywords: toLines(keywords),
      locations: toLines(locations),
      wordLimit: Number(wordLimit) || 800,
      postsPerDay: Number(postsPerDay) || 1,
      autoPublish,
      language,
      categoryId: categoryId === NO_CATEGORY ? "" : categoryId,
    };
  }

  async function save() {
    setSaving(true);
    try {
      await api.patch("/api/admin/ai-blog", payload());
      toast.success("Saved.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function generateNow() {
    setRunning(true);
    try {
      // Save first, so the test uses exactly what's on screen.
      await api.patch("/api/admin/ai-blog", payload());
      const res = await api.post<{ post: { id: string; title: string }; message: string }>(
        "/api/admin/ai-blog/run",
      );
      setLastRunAt(new Date().toISOString());
      toast.success(res.message, {
        description: autoPublish ? "Published to the blog." : "Saved as a draft.",
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't generate a post.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Bot className="size-6" /> AI blog writer
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Give it the brief — your topics, keywords, locations and how many to
            post a day — and it writes and publishes on its own, every day.
          </p>
        </div>
        <Button variant="outline" nativeButton={false} render={<Link href="/admin/blog" />}>
          <ExternalLink className="size-4" /> View posts
        </Button>
      </div>

      {!aiReady && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            No AI model is connected yet, so nothing can be written. Set{" "}
            <code className="font-mono text-xs">AI_API_URL</code> (and its key and
            model) in the server config to switch it on. You can still prepare the
            brief below.
          </span>
        </div>
      )}

      <Card>
        <CardContent className="space-y-5">
          <Row
            title="Write and publish daily"
            hint="When off, nothing is written. When on, the daily run posts for you."
          >
            <Switch checked={active} onCheckedChange={setActive} />
          </Row>

          <div className="space-y-1.5">
            <Label htmlFor="biz">What the academy does</Label>
            <Input
              id="biz"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              placeholder="e.g. Digital marketing & coding training academy"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="topics">Topics — one per line</Label>
            <Textarea
              id="topics"
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
              rows={5}
              placeholder={"Digital marketing career scope\nTop data analytics tools in 2026\nHow medical coding certification works"}
            />
            <p className="text-muted-foreground text-xs">
              It works through these in turn, a fresh one each post, and loops back
              round when it reaches the end.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="keywords">Keywords — one per line</Label>
              <Textarea
                id="keywords"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                rows={4}
                placeholder={"digital marketing course\nSEO training\njob-ready skills"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="locations">Locations — one per line</Label>
              <Textarea
                id="locations"
                value={locations}
                onChange={(e) => setLocations(e.target.value)}
                rows={4}
                placeholder={"Mumbai\nVikhroli\nMaharashtra"}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="words">Words per post</Label>
              <Input
                id="words"
                type="number"
                min={100}
                max={5000}
                value={wordLimit}
                onChange={(e) => setWordLimit(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="perday">Posts per day</Label>
              <Input
                id="perday"
                type="number"
                min={1}
                max={10}
                value={postsPerDay}
                onChange={(e) => setPostsPerDay(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lang">Language</Label>
              <Input
                id="lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="English"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>File posts under</Label>
            <Select value={categoryId} onValueChange={(v) => setCategoryId(v ?? NO_CATEGORY)}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v) =>
                    v === NO_CATEGORY
                      ? "No category"
                      : (categories.find((c) => c.id === v)?.name ?? "No category")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Row
            title="Publish straight away"
            hint="Off keeps each post as a draft for someone to look over first."
          >
            <Switch checked={autoPublish} onCheckedChange={setAutoPublish} />
          </Row>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">
          {lastRunAt
            ? `Last wrote on ${new Date(lastRunAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`
            : "Hasn't written anything yet."}
          {aiReady ? ` Model: ${modelName}.` : ""}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => void generateNow()}
            disabled={running || saving || !aiReady}
            title={!aiReady ? "Connect an AI model first" : undefined}
          >
            {running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Generate one now
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Save brief
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </div>
      <div className="mt-0.5 shrink-0">{children}</div>
    </div>
  );
}
