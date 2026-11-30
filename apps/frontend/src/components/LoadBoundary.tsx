import { useEffect, useState, type ReactNode } from 'react'
import type { LoadStatus } from '../hooks/useInitialLoad'

/**
 * Abaixo deste tempo o indicador não aparece: uma resposta rápida passa direto da área em branco para os
 * dados, sem um spinner piscando na tela (KAN-79).
 */
export const LOADING_INDICATOR_DELAY_MS = 300

export function LoadingIndicator({ label = 'Carregando...' }: Readonly<{ label?: string }>) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), LOADING_INDICATOR_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  return <div className="page-loading" aria-busy="true">
    {visible && <output><span className="spinner" aria-hidden="true" />{label}</output>}
  </div>
}

interface LoadBoundaryProps {
  status: LoadStatus
  error: string
  onRetry?: () => void
  label?: string
  children: ReactNode
}

/** Renderiza o conteúdo só depois que a primeira carga dá certo; antes disso, o indicador de carregamento ou o erro. */
export function LoadBoundary({ status, error, onRetry, label, children }: Readonly<LoadBoundaryProps>) {
  if (status === 'loading') return <LoadingIndicator label={label} />
  if (status === 'error') return <div className="alert error" role="alert">
    <span>{error}</span>
    {onRetry && <button type="button" onClick={onRetry}>Tentar de novo</button>}
  </div>
  return <>{children}</>
}
