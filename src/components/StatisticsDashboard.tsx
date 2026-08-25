'use client';

import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { SitemapEntry } from '@/types/sitemap';
import { analyzeSitemap, getTopDomains } from '@/lib/sitemapAnalyzer';
import { BarChart3, Globe, Calendar, Star, Shield } from 'lucide-react';

interface StatisticsDashboardProps {
  entries: SitemapEntry[];
}

export function StatisticsDashboard({ entries }: StatisticsDashboardProps) {
  // Analysis walks every entry, so it must not rerun on unrelated renders.
  // The hooks run before the empty check to keep hook order stable.
  const stats = React.useMemo(() => analyzeSitemap(entries), [entries]);
  const topDomains = React.useMemo(() => getTopDomains(stats, 5), [stats]);

  if (entries.length === 0) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold mb-2">Analytics</h2>
        <p className="text-muted-foreground">
          Detailed statistics and insights from your sitemap
        </p>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <BarChart3 className="w-8 h-8 mx-auto mb-2 text-primary" />
              <div className="text-3xl font-bold">{stats.totalUrls}</div>
              <div className="text-sm text-muted-foreground">Total URLs</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <Globe className="w-8 h-8 mx-auto mb-2 text-green-500" />
              <div className="text-3xl font-bold">
                {Object.keys(stats.domainDistribution).length}
              </div>
              <div className="text-sm text-muted-foreground">Domains</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <Shield className="w-8 h-8 mx-auto mb-2 text-blue-500" />
              <div className="text-3xl font-bold">
                {Math.round((stats.protocolDistribution.https / stats.totalUrls) * 100)}%
              </div>
              <div className="text-sm text-muted-foreground">HTTPS</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <Star className="w-8 h-8 mx-auto mb-2 text-yellow-500" />
              <div className="text-3xl font-bold">
                {stats.averagePriority?.toFixed(2) || 'N/A'}
              </div>
              <div className="text-sm text-muted-foreground">Avg Priority</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Statistics */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Field Coverage */}
        <Card>
          <CardHeader>
            <CardTitle>Field Coverage</CardTitle>
            <CardDescription>Percentage of URLs with each field</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span>Last Modified</span>
                <span className="font-medium">
                  {Math.round((stats.withLastModified / stats.totalUrls) * 100)}%
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary rounded-full h-2"
                  style={{
                    width: `${(stats.withLastModified / stats.totalUrls) * 100}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm mb-1">
                <span>Change Frequency</span>
                <span className="font-medium">
                  {Math.round((stats.withChangeFreq / stats.totalUrls) * 100)}%
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-green-500 rounded-full h-2"
                  style={{
                    width: `${(stats.withChangeFreq / stats.totalUrls) * 100}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm mb-1">
                <span>Priority</span>
                <span className="font-medium">
                  {Math.round((stats.withPriority / stats.totalUrls) * 100)}%
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-yellow-500 rounded-full h-2"
                  style={{
                    width: `${(stats.withPriority / stats.totalUrls) * 100}%`,
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Change Frequency Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Change Frequency</CardTitle>
            <CardDescription>Distribution of update frequencies</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              {Object.entries(stats.changeFreqDistribution)
                .filter(([_, count]) => count > 0)
                .sort(([_, a], [__, b]) => b - a)
                .map(([freq, count]) => (
                  <div key={freq} className="flex justify-between">
                    <span className="capitalize">{freq}</span>
                    <span className="font-medium">
                      {count} ({Math.round((count / stats.totalUrls) * 100)}%)
                    </span>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>

        {/* Priority Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Priority Distribution</CardTitle>
            <CardDescription>URLs by priority level</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>High (0.8 - 1.0)</span>
                <span className="font-medium">
                  {stats.priorityDistribution.high} (
                  {Math.round((stats.priorityDistribution.high / stats.totalUrls) * 100)}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Medium (0.5 - 0.79)</span>
                <span className="font-medium">
                  {stats.priorityDistribution.medium} (
                  {Math.round((stats.priorityDistribution.medium / stats.totalUrls) * 100)}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Low (0.0 - 0.49)</span>
                <span className="font-medium">
                  {stats.priorityDistribution.low} (
                  {Math.round((stats.priorityDistribution.low / stats.totalUrls) * 100)}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span>None</span>
                <span className="font-medium">
                  {stats.priorityDistribution.none} (
                  {Math.round((stats.priorityDistribution.none / stats.totalUrls) * 100)}%)
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Top Domains */}
        <Card>
          <CardHeader>
            <CardTitle>Top Domains</CardTitle>
            <CardDescription>Most frequent domains in sitemap</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              {topDomains.map((domain, index) => (
                <div key={index} className="flex justify-between">
                  <span className="truncate flex-1 mr-2">{domain.domain}</span>
                  <span className="font-medium whitespace-nowrap">
                    {domain.count} ({domain.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Update Timeline */}
      {stats.mostRecentUpdate && stats.oldestUpdate && (
        <Card>
          <CardHeader>
            <CardTitle>Update Timeline</CardTitle>
            <CardDescription>Date range of sitemap updates</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-around">
              <div className="text-center">
                <Calendar className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
                <div className="text-sm text-muted-foreground">Oldest Update</div>
                <div className="text-lg font-semibold">{stats.oldestUpdate}</div>
              </div>
              <div className="text-muted-foreground">→</div>
              <div className="text-center">
                <Calendar className="w-6 h-6 mx-auto mb-2 text-primary" />
                <div className="text-sm text-muted-foreground">Most Recent</div>
                <div className="text-lg font-semibold">{stats.mostRecentUpdate}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
