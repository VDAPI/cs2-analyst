/**
 * One Redis subscription per process, however many people watch: every open
 * stream registers a listener here and gets the events of its match.
 */
import type Redis from "ioredis";
import { createSubscriber } from "./redis";
import { readSnapshot, type BusEvent, type LiveSnapshot } from "./session";
import type { LiveKeys } from "./rules";
import type { LiveEvent } from "@/lib/replay/live";

export interface LiveListener {
  /** Ready to send, the same text for everybody. */
  onEvent: (event: LiveEvent) => void;
  /** Start from scratch: a session began, or events may have been missed. */
  onSnapshot: (snapshot: LiveSnapshot) => void;
}

interface Channel {
  keys: LiveKeys;
  listeners: Set<LiveListener>;
  /** A re-read asked for while one was running. */
  reading: boolean;
  again: boolean;
  full: boolean;
}

class LiveHub {
  private redis: Redis | null = null;
  private channels = new Map<string, Channel>();
  private down = false;

  private connection(): Redis {
    if (this.redis) return this.redis;
    const redis = createSubscriber();
    redis.on("message", (name: string, raw: string) => {
      const channel = this.channels.get(name);
      if (channel) this.receive(channel, JSON.parse(raw) as BusEvent);
    });
    redis.on("close", () => {
      if (this.down) return;
      this.down = true;
      for (const c of this.channels.values()) this.send(c, { type: "down" });
    });
    redis.on("ready", () => {
      if (!this.down) return;
      this.down = false;
      // ioredis has subscribed again; whatever was sent meanwhile is lost.
      for (const c of this.channels.values()) void this.read(c, true);
    });
    this.redis = redis;
    return redis;
  }

  /** Resolves once events flow (or at once while Redis is down). Returns the unregister function. */
  async listen(keys: LiveKeys, listener: LiveListener): Promise<() => void> {
    const redis = this.connection();
    let channel = this.channels.get(keys.channel);
    if (!channel) {
      channel = { keys, listeners: new Set(), reading: false, again: false, full: false };
      this.channels.set(keys.channel, channel);
    }
    channel.listeners.add(listener);
    const c = channel;
    // Always asked: a second SUBSCRIBE is free and also waits for the first.
    const subscribed = redis.subscribe(keys.channel).catch(() => {});
    if (!this.down) await Promise.race([subscribed, new Promise((r) => setTimeout(r, 2_000))]);
    return () => {
      if (!c.listeners.delete(listener) || c.listeners.size > 0) return;
      if (this.channels.get(keys.channel) !== c) return;
      this.channels.delete(keys.channel);
      void redis.unsubscribe(keys.channel).catch(() => {});
    };
  }

  private send(channel: Channel, event: LiveEvent) {
    for (const l of channel.listeners) l.onEvent(event);
  }

  private receive(channel: Channel, event: BusEvent) {
    if (event.type === "sync") void this.read(channel, true);
    else if (event.type === "members") void this.read(channel, false);
    else this.send(channel, event);
  }

  /** Reads the session once for everybody; requests during a read share the next one. */
  private async read(channel: Channel, full: boolean) {
    channel.full ||= full;
    if (channel.reading) {
      channel.again = true;
      return;
    }
    channel.reading = true;
    try {
      do {
        channel.again = false;
        const wantFull = channel.full;
        channel.full = false;
        const snapshot = await readSnapshot(channel.keys);
        for (const l of channel.listeners) {
          if (wantFull) l.onSnapshot(snapshot);
          else l.onEvent({ type: "members", members: snapshot.members, leaderOnline: snapshot.leaderOnline });
        }
      } while (channel.again);
    } catch {
      // Redis went away again: "ready" re-reads.
    } finally {
      channel.reading = false;
    }
  }
}

const store = globalThis as typeof globalThis & { __liveHub?: LiveHub };
export const liveHub = (): LiveHub => (store.__liveHub ??= new LiveHub());
