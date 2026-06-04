export interface ShellNotification {
  id: string;
  title: string;
  body?: string;
  createdAt: string;
  unread: boolean;
}

export class NotificationStore {
  private readonly notifications: ShellNotification[] = [];
  private readonly listeners = new Set<() => void>();

  create(input: { title: string; body?: string }): string {
    const id = crypto.randomUUID();
    this.notifications.push({ id, title: input.title, body: input.body, createdAt: new Date().toISOString(), unread: true });
    this.emit();
    return id;
  }

  list(): ShellNotification[] {
    return [...this.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  unreadCount(): number {
    return this.notifications.filter((notification) => notification.unread).length;
  }

  markAllRead(): void {
    for (const notification of this.notifications) notification.unread = false;
    this.emit();
  }

  clear(): void {
    this.notifications.splice(0, this.notifications.length);
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
