import { useEffect, useEffectEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../api/apiError'
import { getEvent, getEventHistory, updateEvent, type EventHistory } from '../api/eventsApi'
import { listTasks } from '../api/tasksApi'
import { applyEventRules, getEventRuleMatches, listEventRuleApplications, type RuleApplication } from '../api/rulesApi'
import { listTeams, listTeamsByEvent } from '../api/teamsApi'
import { useAuth } from '../contexts/useAuth'
import { Badge } from '../components/Badge'
import { Icon } from '../components/Icon'
import { Notice } from '../components/Notice'
import { RefreshIndicator } from '../components/RefreshIndicator'
import { ReplicateEventDialog } from '../components/ReplicateEventDialog'
import { LoadingIndicator } from '../components/LoadBoundary'
import { usePolling } from '../hooks/usePolling'
import type { Event, EventStatus } from '../types/event'
import type { MatchedRule } from '../types/rule'
import type { Task } from '../types/task'
import { isTaskOverdue, sortTasksBySchedule } from '../utils/taskSchedule'
import type { Team } from '../types/team'
import { EVENT_STATUS_LABELS, TASK_STATUS_LABELS } from '../utils/labels'
import { usePageTitle } from '../hooks/usePageTitle'

const STATUS_STEPS: Array<{ status: Exclude<EventStatus, 'CANCELADO'>; label: string }> = [
  { status: 'PLANEJAMENTO', label: 'Planejamento' },
  { status: 'CONFIRMADO', label: 'Confirmado' },
  { status: 'EM_ANDAMENTO', label: 'Em andamento' },
  { status: 'CONCLUIDO', label: 'Concluído' },
]
const NEXT_STATUS: Partial<Record<EventStatus, { status: Exclude<EventStatus, 'PLANEJAMENTO' | 'CANCELADO'>; label: string }>> = {
  PLANEJAMENTO: { status: 'CONFIRMADO', label: 'Confirmar' },
  CONFIRMADO: { status: 'EM_ANDAMENTO', label: 'Iniciar evento' },
  EM_ANDAMENTO: { status: 'CONCLUIDO', label: 'Concluir' },
}
const formatDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
const formatShortDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(value))

type BlockState<T> = { status: 'loading' | 'ready' | 'hidden' | 'error'; data?: T; message?: string }
const loading = <T,>(): BlockState<T> => ({ status: 'loading' })
// O painel de regras tem dois conteúdos: as regras que combinam (planejamento) e as aplicadas (após a
// confirmação). O tipo carrega qual dos dois foi buscado, para a renderização nunca misturar os formatos.
type RulesView = { kind: 'matches'; items: MatchedRule[] } | { kind: 'applications'; items: RuleApplication[] }
const isForbidden = (cause: unknown) => (cause as { response?: { status?: number } })?.response?.status === 403

function BlockError({ message, retry }: Readonly<{ message: string; retry: () => void }>) {
  return <div className="block-error"><Notice message={message} error /><button type="button" className="link-button" onClick={retry}>Tentar de novo</button></div>
}

// A key faz a Central reiniciar do zero (estado de carregamento, menus e diálogos) quando a rota troca de
// evento, como ao abrir uma réplica a partir do evento de origem. Assim a carga inicial não precisa
// resetar estado dentro do efeito.
export function EventDetailsPage() {
  const { id = '' } = useParams<{ id: string }>()
  return <EventCentral key={id} id={id} />
}

function EventCentral({ id }: Readonly<{ id: string }>) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const hasPermission = (permission: string) => Boolean(user?.roles?.some((role) => role.permissions.includes(permission)))
  const [eventState, setEventState] = useState<BlockState<Event>>(loading())
  // Enquanto o evento carrega (ou se falhar), a aba mostra o nome genérico da tela.
  usePageTitle(eventState.data?.name ?? 'Evento')
  const [teamsState, setTeamsState] = useState<BlockState<Array<{ team: Team; assignedAt: string }>>>(loading())
  const [tasksState, setTasksState] = useState<BlockState<Task[]>>(loading())
  const [rulesState, setRulesState] = useState<BlockState<RulesView>>(loading())
  const [historyState, setHistoryState] = useState<BlockState<EventHistory[]>>(loading())
  const [menuOpen, setMenuOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [actionError, setActionError] = useState('')
  const [rulesAction, setRulesAction] = useState(false)
  const [rulesResult, setRulesResult] = useState('')
  const [replicateOpen, setReplicateOpen] = useState(false)

  // fetch* só alteram o estado quando a resposta chega; load* voltam o bloco para "carregando" antes
  // (recarga e "Tentar de novo"). A carga inicial usa fetch*, pois todo bloco já nasce em loading.
  // Os fetch* usam .then em vez de await para o setState ficar visivelmente fora do corpo do efeito,
  // que é como a regra react-hooks/set-state-in-effect enxerga o fluxo.
  // Em modo silencioso (polling) a falha é relançada para o usePolling manter os dados anteriores.
  const blockFailure = <T,>(setState: (state: BlockState<T>) => void, fallback: string, silent: boolean) => (cause: unknown): undefined => {
    if (silent) throw cause
    setState(isForbidden(cause) ? { status: 'hidden' } : { status: 'error', message: getApiErrorMessage(cause, fallback) })
    return undefined
  }
  const fetchEvent = (silent = false) => getEvent(id).then((data) => {
    setEventState({ status: 'ready', data })
    return data
  }, blockFailure(setEventState, 'Não foi possível carregar o evento', silent))
  const fetchTeams = (silent = false) => Promise.all([listTeamsByEvent(id), listTeams()]).then(([assignments, teams]) => {
    const teamsById = new Map(teams.map((team) => [team.id, team]))
    setTeamsState({ status: 'ready', data: assignments.flatMap((assignment) => { const team = teamsById.get(assignment.teamId); return team ? [{ team, assignedAt: assignment.assignedAt }] : [] }) })
  }, blockFailure(setTeamsState, 'Não foi possível carregar equipes', silent))
  const fetchTasks = (silent = false) => listTasks({ eventId: id })
    .then((data) => { setTasksState({ status: 'ready', data }) }, blockFailure(setTasksState, 'Não foi possível carregar tarefas', silent))
  // Recebe o status explicitamente: ler eventState aqui pegaria o valor de um render anterior (closure).
  const fetchRules = (eventStatus: EventStatus, silent = false) => {
    const request: Promise<RulesView> = eventStatus === 'PLANEJAMENTO'
      ? getEventRuleMatches(id).then((items) => ({ kind: 'matches', items }))
      : listEventRuleApplications(id).then((items) => ({ kind: 'applications', items }))
    return request.then((data) => { setRulesState({ status: 'ready', data }) }, blockFailure(setRulesState, 'Não foi possível carregar regras', silent))
  }
  const fetchHistory = (silent = false) => getEventHistory(id)
    .then((data) => { setHistoryState({ status: 'ready', data }) }, blockFailure(setHistoryState, 'Não foi possível carregar histórico', silent))
  const loadEvent = () => { setEventState(loading()); return fetchEvent() }
  const loadTeams = () => { setTeamsState(loading()); return fetchTeams() }
  const loadTasks = () => { setTasksState(loading()); return fetchTasks() }
  const loadRules = (eventStatus: EventStatus) => { setRulesState(loading()); return fetchRules(eventStatus) }
  const loadHistory = () => { setHistoryState(loading()); return fetchHistory() }

  const fetchAll = () => fetchEvent().then((loaded) => {
    if (loaded) return Promise.allSettled([fetchTeams(), fetchTasks(), fetchRules(loaded.status), fetchHistory()])
  })
  // Effect Event: a carga inicial usa as funções do render atual sem listá-las como dependência. Com a key
  // no componente de rota, o id não muda durante a vida desta instância.
  const loadInitial = useEffectEvent(() => { void fetchAll() })
  useEffect(() => { loadInitial() }, [])

  const pollAll = async () => {
    // Em modo silencioso fetchEvent lança o erro em vez de retornar vazio, então current é sempre definido.
    const current = await fetchEvent(true)
    if (!current) return
    await Promise.all([fetchTeams(true), fetchTasks(true), fetchRules(current.status, true), fetchHistory(true)])
  }
  const { lastUpdatedAt, refreshing, refresh } = usePolling(pollAll, { enabled: eventState.status === 'ready' })

  const event = eventState.data
  const next = event ? NEXT_STATUS[event.status] : undefined
  const tasks = tasksState.data ?? []
  const openUnassigned = tasks.filter((task) => !task.assignedTeamId && ['PENDENTE', 'EM_ANDAMENTO'].includes(task.status))
  const progressTasks = tasks.filter((task) => task.status !== 'CANCELADA')
  const completedTasks = progressTasks.filter((task) => task.status === 'CONCLUIDA').length

  const changeStatus = async (status: EventStatus, reason?: string) => {
    if (!event) return
    setActionError('')
    try {
      const updated = await updateEvent(event.id, { status, ...(reason ? { reason } : {}) })
      // A resposta do PUT não traz a linhagem do RF25 (só a leitura do detalhe traz) e a troca de status nunca a altera.
      setEventState({ status: 'ready', data: { ...updated, sourceEvent: event.sourceEvent, replicas: event.replicas } })
      setCancelOpen(false); setMenuOpen(false); setCancelReason('')
      if (status === 'CONFIRMADO') await Promise.allSettled([loadTasks(), loadTeams(), loadRules(updated.status)])
    } catch (cause) { setActionError(getApiErrorMessage(cause, 'Não foi possível atualizar o evento')) }
  }

  const cancel = () => {
    if (!cancelReason.trim() && event && ['CONFIRMADO', 'EM_ANDAMENTO'].includes(event.status)) {
      setActionError('Informe o motivo do cancelamento.')
      return
    }
    void changeStatus('CANCELADO', cancelReason.trim() || undefined)
  }

  const reapplyRules = async () => {
    setRulesAction(true); setActionError(''); setRulesResult('')
    try {
      const result = await applyEventRules(id)
      setRulesResult(`${result.tasksCreated} tarefa${result.tasksCreated === 1 ? '' : 's'} criadas, ${result.tasksSkipped} ignorada${result.tasksSkipped === 1 ? '' : 's'}`)
      await Promise.allSettled([loadTasks(), loadTeams(), ...(event ? [loadRules(event.status)] : [])])
    } catch (cause) { setActionError(getApiErrorMessage(cause, 'Não foi possível reaplicar as regras')) }
    finally { setRulesAction(false) }
  }

  if (eventState.status === 'loading') return <main className="app-shell"><LoadingIndicator label="Carregando evento..." /></main>
  if (eventState.status === 'hidden') return <main className="app-shell"><Notice message="Você não tem acesso a este evento." error /></main>
  if (eventState.status === 'error') return <main className="app-shell"><BlockError message={eventState.message ?? 'Não foi possível carregar o evento'} retry={() => void loadEvent()} /></main>
  if (!event) return null

  return <main className="app-shell event-details-page">
    <header className="event-details-header"><div><button type="button" className="link-button back-link" onClick={() => navigate('/events')}><Icon name="chevron-left" />Eventos</button><span className="eyebrow">CENTRAL DO EVENTO</span><h1>{event.name}</h1><p className="event-meta">{formatDate(event.eventDate)} · {event.location} · {event.guestsCount} convidados</p>{event.sourceEvent && <p className="event-lineage"><Icon name="copy" />Replicado de {event.sourceEvent.deletedAt ? <span>{event.sourceEvent.name} (excluído)</span> : <Link to={`/events/${event.sourceEvent.id}`}>{event.sourceEvent.name}</Link>}</p>}</div><div className="event-header-actions"><RefreshIndicator lastUpdatedAt={lastUpdatedAt} refreshing={refreshing} onRefresh={() => void refresh()} />{hasPermission('events:update') && next && <button type="button" className="secondary" onClick={() => void changeStatus(next.status)}>{next.label}</button>}{hasPermission('events:replicate') && <button type="button" className="secondary outline" onClick={() => setReplicateOpen(true)}><Icon name="copy" /> Replicar evento</button>}<div className="more-actions"><button type="button" className="secondary outline" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>Mais ações <Icon name="chevron-down" /></button>{menuOpen && <div className="action-menu"><button type="button" onClick={() => setCancelOpen(true)}>Cancelar evento</button></div>}</div></div></header>
    <div className="event-status-steps" aria-label="Etapas do evento">{STATUS_STEPS.map((step, index) => <div key={step.status} className={`event-step ${step.status === event.status ? 'current' : ''} ${STATUS_STEPS.findIndex((item) => item.status === event.status) > index ? 'complete' : ''}`}><span>{index + 1}</span>{step.label}</div>)}</div>
    {actionError && <Notice message={actionError} error />}
    {replicateOpen && <ReplicateEventDialog source={event} onClose={() => setReplicateOpen(false)} onReplicated={(replica) => { setReplicateOpen(false); navigate(`/events/${replica.id}`) }} />}
    {cancelOpen && <section className="cancel-panel"><h2>Cancelar evento</h2><label>Motivo do cancelamento<textarea aria-label="Motivo do cancelamento" value={cancelReason} onChange={(changeEvent) => setCancelReason(changeEvent.target.value)} /></label><div className="form-actions"><button type="button" className="link-button" onClick={() => setCancelOpen(false)}>Voltar</button><button type="button" className="danger-button" onClick={cancel}>Confirmar cancelamento</button></div></section>}
    {openUnassigned.length > 0 && <section className="event-alert" role="alert"><Icon name="alert" /><div><strong>Há tarefas sem equipe alocada</strong><span>{openUnassigned.length} tarefa{openUnassigned.length === 1 ? '' : 's'} precisam de atenção.</span></div><button type="button" onClick={() => document.getElementById('event-teams')?.scrollIntoView({ behavior: 'smooth' })}>Alocar equipe</button></section>}
    <div className="event-details-grid">
      <div className="event-details-main">
        {teamsState.status !== 'hidden' && <section className="event-panel" id="event-teams"><div className="panel-heading"><h2>Equipes designadas</h2><Link className="panel-link" to="/teams">Alocar equipe</Link></div>{teamsState.status === 'error' && <BlockError message={teamsState.message ?? 'Não foi possível carregar equipes'} retry={() => void loadTeams()} />}{teamsState.status === 'ready' && (teamsState.data?.length ? <div className="team-list">{teamsState.data.map(({ team, assignedAt }) => <div className="team-row" key={team.id}><span className="team-avatar"><Icon name="users" /></span><div><strong>{team.name}</strong><small>{team.specialty} · atribuída em {formatShortDate(assignedAt)}</small></div><Badge tone={team.status === 'ATIVA' ? 'active' : 'inactive'}>{team.status === 'ATIVA' ? 'Ativa' : 'Inativa'}</Badge></div>)}</div> : <p className="empty-state">Nenhuma equipe designada.</p>)}</section>}
        {tasksState.status !== 'hidden' && <section className="event-panel"><div className="panel-heading"><h2>Tarefas do evento</h2><Link className="panel-link" to="/tasks">Ver no quadro</Link></div>{tasksState.status === 'error' && <BlockError message={tasksState.message ?? 'Não foi possível carregar tarefas'} retry={() => void loadTasks()} />}{tasksState.status === 'ready' && <><div className="progress-summary"><strong>{completedTasks} de {progressTasks.length}</strong><span>tarefas concluídas</span><div className="progress-track"><span style={{ width: `${progressTasks.length ? completedTasks / progressTasks.length * 100 : 0}%` }} /></div></div><div className="task-list">{sortTasksBySchedule(tasks).map((task) => <EventTaskRow key={task.id} task={task} />)}</div></>}</section>}
      </div>
      <div className="event-details-side">
        <ClientPanel client={event.client} />
        {event.replicas && event.replicas.length > 0 && <ReplicasPanel replicas={event.replicas} />}
        {rulesState.status !== 'hidden' && <section className="event-panel"><div className="panel-heading"><h2>{event.status === 'PLANEJAMENTO' ? 'Motor de regras' : 'Regras aplicadas'}</h2>{event.status !== 'PLANEJAMENTO' && hasPermission('rules:apply') && <button type="button" className="panel-link button-link" onClick={() => void reapplyRules()} disabled={rulesAction}><Icon name="bolt" />{rulesAction ? 'Reaplicando...' : 'Reaplicar'}</button>}</div>{rulesResult && <p className="alert">{rulesResult}</p>}{rulesState.status === 'error' && <BlockError message={rulesState.message ?? 'Não foi possível carregar regras'} retry={() => void loadRules(event.status)} />}{rulesState.status === 'ready' && rulesState.data?.kind === 'matches' && <RuleMatches data={rulesState.data.items} />}{rulesState.status === 'ready' && rulesState.data?.kind === 'applications' && <AppliedRules data={rulesState.data.items} />}</section>}
        {historyState.status !== 'hidden' && <section className="event-panel"><div className="panel-heading"><h2>Histórico</h2></div>{historyState.status === 'error' && <BlockError message={historyState.message ?? 'Não foi possível carregar histórico'} retry={() => void loadHistory()} />}{historyState.status === 'ready' && (historyState.data?.length ? <ul className="event-history-list">{historyState.data.map((item) => <li key={item.id}><span /><div><strong>{item.message}</strong><small>{item.actorName ?? 'Sistema'} · {formatDate(item.createdAt)}</small></div></li>)}</ul> : <p className="empty-state">Nenhum registro no histórico.</p>)}</section>}
      </div>
    </div>
  </main>
}

// O cliente vem embutido no GET /events/:id, então este bloco não precisa de requisição nem permissão extra.
const TASK_BADGE_TONES: Record<Task['status'], 'active' | 'inactive' | 'viewer'> = { PENDENTE: 'viewer', EM_ANDAMENTO: 'viewer', CONCLUIDA: 'active', CANCELADA: 'inactive' }

function taskDeadline(task: Task) {
  if (!task.dueDate) return 'Sem prazo'
  const overdue = isTaskOverdue(task) ? ' • Atrasada' : ''
  return `Prazo ${formatShortDate(task.dueDate)}${overdue}`
}

function EventTaskRow({ task }: Readonly<{ task: Task }>) {
  return <div className="event-task-row">
    <span className={`task-status-dot ${task.status.toLowerCase()}`}><Icon name={task.status === 'CONCLUIDA' ? 'check' : 'tasks'} /></span>
    <div><strong>{task.title}</strong><small className={isTaskOverdue(task) ? 'overdue' : undefined}>{taskDeadline(task)}</small>{task.sourceTaskId && <small className="copied-task">Copiada do evento de origem</small>}</div>
    <Badge tone={TASK_BADGE_TONES[task.status]}>{TASK_STATUS_LABELS[task.status]}</Badge>
  </div>
}

function ClientPanel({ client }: Readonly<{ client: Event['client'] }>) {
  return <section className="event-panel"><div className="panel-heading"><h2>Cliente</h2></div>
    <div className="team-row"><span className="team-avatar"><Icon name="contact" /></span><div><strong>{client.name}</strong>{client.email && <small>{client.email}</small>}{client.phone && <small>{client.phone}</small>}{!client.email && !client.phone && <small>Sem contato cadastrado</small>}</div>{client.deletedAt && <Badge tone="inactive">Cliente inativo</Badge>}</div></section>
}

// RF25: eventos criados a partir deste como base (linhagem mantida por Event.sourceEventId).
function ReplicasPanel({ replicas }: Readonly<{ replicas: NonNullable<Event['replicas']> }>) {
  return <section className="event-panel"><div className="panel-heading"><h2>Eventos criados a partir deste</h2></div><ul className="applied-rule-list">{replicas.map((replica) => <li key={replica.id}><Icon name="copy" /><div><Link to={`/events/${replica.id}`}>{replica.name}</Link><small>{formatShortDate(replica.eventDate)} · {EVENT_STATUS_LABELS[replica.status]}</small></div></li>)}</ul></section>
}

function RuleMatches({ data }: Readonly<{ data: MatchedRule[] }>) {
  return <><p className="muted">Consulta somente leitura das regras que combinam com este evento.</p>{data.length ? <ul className="rule-match-list">{data.map((match) => <li key={match.rule.id}><strong>{match.rule.name}</strong><span>{match.resourceRequirements.map((item) => `${item.specialty} ×${item.minQuantity}`).join(', ') || 'Sem recursos exigidos'}</span></li>)}</ul> : <p className="empty-state">Nenhuma regra corresponde ao evento.</p>}</>}

function AppliedRules({ data }: { data: RuleApplication[] }) {
  return data.length ? <ul className="applied-rule-list">{data.map((rule) => <li key={rule.ruleId}><Icon name="check" /><div><strong>{rule.ruleName}</strong><small>Aplicada em {formatDate(rule.appliedAt)}</small></div></li>)}</ul> : <p className="empty-state">Nenhuma regra aplicada.</p>
}