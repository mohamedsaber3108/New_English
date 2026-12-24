import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'

const STEPS = [
  {
    target: 'hero',
    title: 'مرحباً! 👋',
    content: 'تعلم الإنجليزية يبدأ من هنا. اختر مستوى مناسب لك.',
    position: 'center'
  },
  {
    target: 'pathways',
    title: 'مسارات التعلم',
    content: 'اختر المسار الذي يناسبGoal: learn in your style.',
    position: 'bottom'
  },
  {
    target: 'course-card',
    title: 'كورسك الشخصي',
    content: 'كل الدروس والمفردات في مكان واحد.',
    position: 'bottom'
  },
  {
    target: 'join-btn',
    title: 'ابدأ الآن',
    content: 'سجل مجاناً وابدأ رحلتك.',
    position: 'top'
  }
]

export function Tour({ onComplete }) {
  const [current, setCurrent] = useState(0)
  const [visible, setVisible] = useState(true)

  // Check if user has seen tour before
  useEffect(() => {
    const seen = localStorage.getItem('tour_seen')
    if (seen) {
      setVisible(false)
      onComplete?.()
    }
  }, [onComplete])

  const complete = () => {
    localStorage.setItem('tour_seen', 'true')
    setVisible(false)
    onComplete?.()
  }

  const skip = () => complete()

  if (!visible) return null

  const step = STEPS[current]
  const isLast = current === STEPS.length - 1

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="tour-overlay"
          onClick={skip}
        >
          <motion.div
            initial={{ scale: 0.9, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, y: 20 }}
            className="tour-card"
            onClick={e => e.stopPropagation()}
          >
            <div className="tour-progress">
              {STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`tour-dot ${i <= current ? 'active' : ''}`}
                />
              ))}
            </div>

            <h3 className="tour-title">{step.title}</h3>
            <p className="tour-content">{step.content}</p>

            <div className="tour-actions">
              <button className="tour-skip" onClick={skip}>
                تخطي
              </button>
              <button
                className="tour-next"
                onClick={() => isLast ? complete() : setCurrent(c => c + 1)}
              >
                {isLast ? 'ابدأ' : 'التالي'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// Hook to trigger tour
export function useTour() {
  const [showTour, setShowTour] = useState(false)

  const checkTour = () => {
    const seen = localStorage.getItem('tour_seen')
    if (!seen) setShowTour(true)
  }

  const resetTour = () => {
    localStorage.removeItem('tour_seen')
    setShowTour(true)
  }

  return { showTour, checkTour, resetTour }
}