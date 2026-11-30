import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { getApiErrorMessage } from '../api/apiError'

export type LoadStatus = 'loading' | 'ready' | 'error'

interface UseInitialLoadOptions<T> {
  /** Aplica os dados buscados ao estado da tela. Nunca é chamado para uma resposta que já não é a atual. */
  onData: (data: T) => void
  /** Mensagem exibida quando a API não envia uma. */
  errorMessage: string
  /** Filtros serializados: quando muda, os dados são buscados de novo sem voltar para o carregamento. */
  key?: string
  /** Enquanto for falso, nada é requisitado (por exemplo, uma aba que não está aberta). */
  enabled?: boolean
}

type LoadState = { status: LoadStatus; message: string }

/**
 * KAN-79: acompanha a primeira carga de uma tela para ela nunca exibir dados provisórios (totais zerados, listas
 * vazias) antes da resposta da API. Só a primeira carga passa por 'loading'; depois disso, as recargas causadas
 * por uma nova key mantêm os dados atuais na tela e uma falha é informada como refreshError em vez de error.
 * Respostas atrasadas de uma key antiga são descartadas.
 */
export function useInitialLoad<T>(fetcher: () => Promise<T>, { onData, errorMessage, key = '', enabled = true }: UseInitialLoadOptions<T>) {
  const [state, setState] = useState<LoadState>({ status: 'loading', message: '' })
  const [attempt, setAttempt] = useState(0)
  const runFetch = useEffectEvent(fetcher)
  const applyData = useEffectEvent(onData)
  const applyError = useEffectEvent((cause: unknown) => {
    const message = getApiErrorMessage(cause, errorMessage)
    setState((current) => ({ status: current.status === 'ready' ? 'ready' : 'error', message }))
  })

  useEffect(() => {
    if (!enabled) return undefined
    let active = true
    runFetch()
      .then((data) => {
        if (!active) return
        applyData(data)
        setState({ status: 'ready', message: '' })
      })
      .catch((cause: unknown) => { if (active) applyError(cause) })
    return () => { active = false }
  }, [enabled, key, attempt])

  const retry = useCallback(() => {
    setState((current) => (current.status === 'error' ? { status: 'loading', message: '' } : current))
    setAttempt((count) => count + 1)
  }, [])

  return {
    status: state.status,
    /** Falha da primeira carga: a tela não tem dados para mostrar. */
    error: state.status === 'error' ? state.message : '',
    /** Falha de uma recarga posterior: os dados anteriores continuam na tela. */
    refreshError: state.status === 'ready' ? state.message : '',
    retry,
  }
}
