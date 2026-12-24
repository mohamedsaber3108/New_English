import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Search, X, Volume2 } from 'lucide-react'

const DICTIONARY_API = '/api/v1/dictionary'

export function DictionaryPopup({ children }) {
  const [popup, setPopup] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const popupRef = useRef(null)

  useEffect(() => {
    const handleClick = async (e) => {
      const selection = window.getSelection()
      const word = selection.toString().trim()
      
      if (!word || word.length < 2 || word.length > 30) return
      if (e.target.closest('.dictionary-popup, .no-tap')) return

      // Show popup immediately with loading state
      const rect = e.target.getBoundingClientRect()
      setPopup({
        word,
        x: rect.left + rect.width / 2,
        y: rect.bottom + 8,
        loading: true
      })
      setError(null)

      try {
        const res = await fetch(`${DICTIONARY_API}?word=${encodeURIComponent(word)}`)
        if (!res.ok) throw new Error('Word not found')
        const data = await res.json()
        
        setPopup(p => p ? { ...p, ...data, loading: false } : null)
      } catch (err) {
        setError('Definition not available')
        setPopup(p => p ? { ...p, loading: false } : null)
      }
    }

    document.addEventListener('mouseup', handleClick)
    return () => document.removeEventListener('mouseup', handleClick)
  }, [])

  const close = () => setPopup(null)

  useEffect(() => {
    if (!popup) return
    const handleClickOutside = (e) => {
      if (popupRef.current && !popupRef.current.contains(e.target)) {
        close()
      }
    }
    setTimeout(() => document.addEventListener('click', handleClickOutside), 0)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [popup])

  const speak = (word) => {
    const utt = new SpeechSynthesisUtterance(word)
    utt.lang = 'en-US'
    speechSynthesis.speak(utt)
  }

  return (
    <>
      {children}
      <AnimatePresence>
        {popup && (
          <motion.div
            ref={popupRef}
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            className="dictionary-popup"
            style={{
              left: Math.min(popup.x, window.innerWidth - 300),
              top: popup.y
            }}
            onClick={e => e.stopPropagation()}
          >
            <button className="dict-close" onClick={close}><X size={14}/></button>
            
            {popup.loading ? (
              <div className="dict-loading">Loading...</div>
            ) : error ? (
              <div className="dict-error">{error}</div>
            ) : (
              <>
                <div className="dict-header">
                  <span className="dict-word">{popup.word}</span>
                  {popup.phonetic && <span className="dict-phonetic">{popup.phonetic}</span>}
                  <button className="dict-speak" onClick={() => speak(popup.word)}>
                    <Volume2 size={14}/>
                  </button>
                </div>
                
                {popup.partOfSpeech && (
                  <span className="dict-pos">{popup.partOfSpeech}</span>
                )}
                
                {popup.definition && (
                  <p className="dict-definition">{popup.definition}</p>
                )}
                
                {popup.arabic && (
                  <p className="dict-arabic">{popup.arabic}</p>
                )}
                
                {popup.example && (
                  <p className="dict-example">"{popup.example}"</p>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

// Hook for manual lookup
export function useDictionary() {
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const lookup = async (word) => {
    if (!word) return
    setLoading(true)
    setError(null)
    
    try {
      const res = await fetch(`${DICTIONARY_API}?word=${encodeURIComponent(word)}`)
      if (!res.ok) throw new Error('Not found')
      const data = await res.json()
      setResult(data)
    } catch (err) {
      setError(err.message)
      setResult(null)
    } finally {
      setLoading(false)
    }
  }

  const clear = () => {
    setResult(null)
    setError(null)
  }

  return { result, loading, error, lookup, clear }
}