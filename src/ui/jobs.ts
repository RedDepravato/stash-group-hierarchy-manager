// Saves that run while the window stays usable: a group made with + and the queue's Save and next. One at a time, in
// order, so two runActions never overlap. A scene's picks may hold a placeholder for a group still being made. Its
// save runs after that create and gets the real id.
import type { Library } from "../model/types";

export type Step = (name: string, done: number, total: number) => void;

export interface SceneEdit {
  sceneId: string;
  groupIds: string[];
  title: string;
  studioId: string | null;
}

export interface JobDeps {
  create(mainId: string, name: string, step: Step): Promise<{ id: string; library: Library }>;
  save(edit: SceneEdit, step: Step): Promise<void>;
  errorText(e: unknown): string;
  onSaved?(sceneId: string): void;
  onFailed?(edit: SceneEdit, error: string): void;
  /** something to redraw: the footer's status */
  onChange?(): void;
}

export type Made = { id: string; library: Library } | { error: string };

const PENDING = "pending:";
export const isPending = (id: string) => id.startsWith(PENDING);

export class Jobs {
  private tail: Promise<void> = Promise.resolve();
  private running = 0;
  private n = 0;
  private made: Record<string, string> = {};
  private failedMake: Record<string, { name: string; error: string }> = {};
  private scenes = new Set<string>();
  /** the running save's step, for the closing overlay */
  progress: { name: string; done: number; total: number } | null = null;

  constructor(private d: JobDeps) {}

  private queue(job: (step: Step) => Promise<void>): void {
    this.running++;
    const step: Step = (name, done, total) => {
      this.progress = { name, done, total };
      this.d.onChange?.();
    };
    this.tail = this.tail
      .then(() => job(step))
      .catch(() => undefined)
      .then(() => {
        this.running--;
        this.progress = null;
        this.d.onChange?.();
      });
  }

  /** + : the placeholder goes into the scene's picks at once, and `made` resolves when the group exists (or failed) */
  create(mainId: string, name: string): { placeholder: string; made: Promise<Made> } {
    const placeholder = PENDING + ++this.n;
    const made = new Promise<Made>((resolve) =>
      this.queue(async (step) => {
        try {
          const r = await this.d.create(mainId, name, step);
          this.made[placeholder] = r.id;
          resolve(r);
        } catch (e) {
          const error = this.d.errorText(e);
          this.failedMake[placeholder] = { name, error };
          resolve({ error });
        }
      }),
    );
    return { placeholder, made };
  }

  /** The real ids for a pick list. A group whose create failed (or isn't made yet) throws. */
  resolve(ids: string[]): string[] {
    return ids.map((id) => {
      if (!isPending(id)) return id;
      const f = this.failedMake[id];
      if (f) throw new Error(`Could not create "${f.name}": ${f.error}`);
      const m = this.made[id];
      if (!m) throw new Error("A new group is still being created");
      return m;
    });
  }

  /** The picks to show again after a failed save: made groups by their id, failed ones dropped. */
  clean(ids: string[]): string[] {
    return ids.flatMap((id) => (!isPending(id) ? [id] : this.made[id] ? [this.made[id]] : []));
  }

  /** Save and next: saves after everything already queued */
  save(edit: SceneEdit): void {
    this.scenes.add(edit.sceneId);
    this.d.onChange?.();
    this.queue(async (step) => {
      try {
        await this.d.save({ ...edit, groupIds: this.resolve(edit.groupIds) }, step);
        this.scenes.delete(edit.sceneId);
        this.d.onSaved?.(edit.sceneId);
      } catch (e) {
        this.scenes.delete(edit.sceneId);
        this.d.onFailed?.(edit, this.d.errorText(e));
      }
    });
  }

  /** this scene is saving or waiting to save */
  has(sceneId: string): boolean {
    return this.scenes.has(sceneId);
  }

  /** scene saves still running or waiting */
  get saving(): number {
    return this.scenes.size;
  }

  /** the scene being saved, or the first one waiting */
  get current(): string | null {
    return this.scenes.values().next().value ?? null;
  }

  get busy(): boolean {
    return this.running > 0;
  }

  /** resolves once everything queued so far has finished */
  idle(): Promise<void> {
    return this.tail;
  }
}
