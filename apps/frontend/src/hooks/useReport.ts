import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { getApiErrorMessage } from '../api/apiError'

type Settled<T> = { requestKey: string; data?: T; error: string }

/**
 * Carrega um relatório sempre que a key (filtros serializados) muda. O carregamento é derivado da comparação
 * entre a key já resolvida e a atual, então o efeito nunca altera o estado de forma síncrona; os dados anteriores
 * continuam na tela enquanto a próxima requisição roda, e respostas atrasadas de uma key antiga são descartadas.
 * Uma key null significa que os filtros são inválidos e nada é requisitado.
 */
export function useReport<T>(load: () => Promise<T>, key: string | null) {
  const [reloadCount, setReloadCount] = useState(0)
  const [settled, setSettled] = useState<Settled<T>>()
  const [lastData, setLastData] = useState<T>()
  const requestKey = key === null ? null : `${key}#${reloadCount}`
  const runLoad = useEffectEvent(load)

  useEffect(() => {
    if (requestKey === null) return
    let active = true
    runLoad()
      .then((data) => { if (active) { setSettled({ requestKey, data, error: '' }); setLastData(data) } })
      .catch((cause: unknown) => { if (active) setSettled({ requestKey, error: getApiErrorMessage(cause, 'Não foi possível carregar o relatório') }) })
    return () => { active = false }
  }, [requestKey])

  const reload = useCallback(() => setReloadCount((count) => count + 1), [])
  const loading = requestKey !== null && settled?.requestKey !== requestKey
  const error = !loading && settled?.requestKey === requestKey ? settled.error : ''

  return { data: lastData, loading, error, reload }
}
