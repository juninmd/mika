import { BentoGrid, GlassCard } from '@mika/sdk-ui/settings'
import { Database, Download, Loader2 } from 'lucide-react'
import { PASSENGER_PATH } from '../../src/components/hud/PassengerChip'
import type { FeatureComponentProps } from '../../src/components/settings/feature-components'
import { configBool, configNum } from '../../src/components/settings/settings-utils'
import { useConfigFlag } from '../../src/hooks/useConfigFlag'
import { useI18n } from '../../src/hooks/useI18n'
import { MemoryGoalsCard } from './memory-goals-card'
import { MemoryHero } from './memory-hero'
import { MemoryLayers } from './memory-layers'
import { MemoryMapCard } from './memory-map-card'
import { MemoryOpenLoopsCard } from './memory-open-loops-card'
import {
  EpisodicCard,
  ErrorNote,
  FactsCard,
  PeopleCard,
  ProfileCard,
  RelationsCard,
  WriteBlockedNote,
} from './memory-panel-cards'
import { MemoryConfigSection, PromptTraceSection } from './memory-panel-sections'
import { factsToReview } from './memory-review'
import { MemoryReviewCard } from './memory-review-card'
import { MemoryThoughtsCard } from './memory-thoughts-card'
import { MemoryTidyCard } from './memory-tidy-card'
import { useMemoryConsole } from './use-memory-console'

type MemoryPanelProps = Pick<FeatureComponentProps, 'config' | 'onSave'>

/** Mirrors Rust `resolve_self_subject`: the user's own facts vs facts filed under someone else. */
const USER_SUBJECTS = new Set(['usuario', 'usuário', 'user', 'eu', 'o usuario', 'mim'])
const isUserSubject = (subject?: string) => USER_SUBJECTS.has((subject ?? 'usuário').trim().toLowerCase())

export function MemoryPanel({ config, onSave }: MemoryPanelProps) {
  const { t } = useI18n()
  const {
    loading,
    error,
    snapshot,
    episodic,
    goals,
    newGoal,
    setNewGoal,
    busyGoal,
    addGoal,
    deleteGoal,
    searchQuery,
    setSearchQuery,
    searchedTerm,
    newFactText,
    setNewFactText,
    factFilter,
    setFactFilter,
    newName,
    setNewName,
    busyFact,
    busyName,
    busyExport,
    load,
    searchEpisodic,
    deleteEpisodic,
    addFact,
    updateFact,
    deleteFact,
    saveName,
    forgetName,
    forgetPerson,
    deleteRelationship,
    exportJson,
    graph,
    people,
    relationships,
    facts,
    supersededFacts,
    replaced,
    tidied,
    busyTidy,
    tidyResult,
    restoreFact,
    tidyNow,
    hasData,
  } = useMemoryConsole()
  const passenger = useConfigFlag(PASSENGER_PATH, false)
  const recordingOff = !configBool(config, 'memory.enabled', true)
  const writeBlocked = passenger || recordingOff
  const reviewFacts = factsToReview(facts, configNum(config, 'memory.reviewedAt', 0), Date.now())

  return (
    <div className="space-y-4">
      <BentoGrid cols="auto">
        <MemoryHero
          config={config}
          onSave={onSave}
          counts={{
            episodic: episodic.length,
            facts: facts.length,
            people: people.length,
            relationships: relationships.length,
          }}
        />
      </BentoGrid>

      <MemoryLayers
        snapshot={snapshot}
        counts={{ episodic: episodic.length, userFacts: facts.filter((f) => isUserSubject(f.subject)).length }}
      />

      <BentoGrid cols="auto">
        <MemoryThoughtsCard config={config} onSave={onSave} snapshot={snapshot} />
      </BentoGrid>

      <BentoGrid cols="auto">
        <MemoryGoalsCard
          goals={goals}
          newGoal={newGoal}
          onNewGoalChange={setNewGoal}
          onAdd={() => void addGoal()}
          onDelete={(id) => void deleteGoal(id)}
          busy={busyGoal}
          writeBlocked={writeBlocked}
        />
      </BentoGrid>

      <BentoGrid cols="auto">
        <MemoryMapCard
          source={{ facts, people, relationships, episodic }}
          superseded={supersededFacts}
          onDeleteFact={(id) => void deleteFact(id)}
          onDeleteEpisode={(id) => void deleteEpisodic(id)}
          onForgetPerson={(name) => void forgetPerson(name)}
        />
      </BentoGrid>

      <BentoGrid cols="auto">
        <GlassCard span="full">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent-rim bg-accent-soft text-accent">
                <Database size={17} aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-main">{t('settings.memory.panel.dataTitle')}</h3>
                <p className="mt-0.5 text-xs text-text-muted">
                  {hasData
                    ? t('settings.memory.panel.recordsActive').replace(
                        '{{count}}',
                        String(episodic.length + people.length + relationships.length + facts.length),
                      )
                    : t('settings.memory.panel.recordsEmpty')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={load}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-raise px-3 py-1.5 text-xs font-bold text-text-main transition hover:border-accent-rim hover:bg-accent-soft hover:text-accent disabled:opacity-50"
              >
                {loading && <Loader2 size={13} className="animate-spin" />}
                {loading ? t('status.loading') : t('settings.modelPicker.refresh')}
              </button>
              <button
                type="button"
                onClick={exportJson}
                disabled={!graph || busyExport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-raise px-3 py-1.5 text-xs font-bold text-text-main transition hover:border-accent-rim hover:bg-accent-soft hover:text-accent disabled:opacity-50"
              >
                <Download size={13} />
                {t('shell.history.exportJson')}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {writeBlocked && <WriteBlockedNote passenger={passenger} />}
            {error && <ErrorNote message={error} />}

            {loading && !snapshot && (
              <div className="flex items-center gap-2 text-xs text-text-muted py-2">
                <Loader2 size={14} className="animate-spin" />
                {t('settings.memory.panel.loadingMemories')}
              </div>
            )}

            <MemoryReviewCard
              facts={reviewFacts}
              replaced={replaced}
              onDelete={(id) => void deleteFact(id)}
              onUpdate={updateFact}
              onAccept={() => void onSave('memory.reviewedAt', Date.now())}
              writeBlocked={writeBlocked}
            />

            <MemoryTidyCard
              facts={tidied}
              enabled={configBool(config, 'memory.tidyEnabled', true)}
              lastAt={configNum(config, 'memory.tidiedAt', 0)}
              busy={busyTidy}
              result={tidyResult}
              writeBlocked={writeBlocked}
              onToggle={(on) => void onSave('memory.tidyEnabled', on)}
              onRestore={(id) => void restoreFact(id)}
              onTidy={() => void tidyNow()}
            />

            <MemoryOpenLoopsCard />

            <EpisodicCard
              memories={episodic}
              query={searchQuery}
              searchedTerm={searchedTerm}
              onQueryChange={setSearchQuery}
              onSearch={(q) => void searchEpisodic(q)}
              onDelete={(id) => void deleteEpisodic(id)}
              busy={loading}
            />

            <FactsCard
              facts={facts}
              replaced={replaced}
              filter={factFilter}
              onFilterChange={setFactFilter}
              newFact={newFactText}
              onNewFactChange={setNewFactText}
              onAdd={() => void addFact()}
              onDelete={(id) => void deleteFact(id)}
              onUpdate={updateFact}
              writeBlocked={writeBlocked}
              busy={busyFact}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <PeopleCard
                people={people}
                onForget={(name) => void forgetPerson(name)}
                loading={loading}
                error={error}
              />
              <RelationsCard
                relationships={relationships}
                onDelete={(id) => void deleteRelationship(id)}
                loading={loading}
                error={error}
              />
            </div>

            <ProfileCard
              name={newName}
              onNameChange={setNewName}
              onSave={() => void saveName()}
              onForget={() => void forgetName()}
              busy={busyName}
              writeBlocked={writeBlocked}
            />
          </div>
        </GlassCard>
      </BentoGrid>

      <MemoryConfigSection config={config} onSave={onSave} />

      <PromptTraceSection />
    </div>
  )
}
