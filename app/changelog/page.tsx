'use client';

import { Sparkles, Wrench, Bug, AlertTriangle } from 'lucide-react';
import { PageBody, PageHeader } from '@/components/tinex/page-header';
import { dateFmt } from '@/lib/date-format';
import { cn } from '@/lib/utils';
import { CHANGELOG, APP_VERSION, getChangeTypeConfig } from '@/shared/config/version';

const typeIcons = {
  feature: Sparkles,
  improvement: Wrench,
  fix: Bug,
  breaking: AlertTriangle,
};

/** «Mar 5, 2026»-style short date from the changelog's YYYY-MM-DD, read as a local date. */
const entryDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : dateFmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(d);
};

export default function ChangelogPage() {
  return (
    <>
      <PageHeader title="Changelog" description={`Current version: ${APP_VERSION}`} backHref="/settings" />
      <PageBody className="max-w-2xl">

        {/* Changelog Entries */}
        <div className="space-y-6">
          {CHANGELOG.map((entry, index) => (
            <div
              key={entry.version}
              className={cn(
                'bg-card rounded-xl border border-border overflow-hidden',
                index === 0 && 'border-primary/50'
              )}
            >
              {/* Version Header */}
              <div className="px-4 py-3 border-b border-border bg-muted/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-bold">v{entry.version}</span>
                    {index === 0 && (
                      <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded-full">
                        Latest
                      </span>
                    )}
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {entryDate(entry.date)}
                  </span>
                </div>
                {entry.title && (
                  <p className="text-sm text-muted-foreground mt-1">{entry.title}</p>
                )}
              </div>

              {/* Changes List */}
              <div className="p-4 space-y-2">
                {entry.changes.map((change, changeIndex) => {
                  const config = getChangeTypeConfig(change.type);
                  const Icon = typeIcons[change.type];

                  return (
                    <div
                      key={changeIndex}
                      className="flex items-start gap-3"
                    >
                      <div className={cn(
                        'flex items-center justify-center w-6 h-6 rounded-md flex-shrink-0 mt-0.5',
                        config.color
                      )}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm">
                          {change.title && <span className="font-medium">{change.title}. </span>}
                          {change.text}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Empty State */}
        {CHANGELOG.length === 0 && (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No changelog entries yet.</p>
          </div>
        )}
      </PageBody>
    </>
  );
}
