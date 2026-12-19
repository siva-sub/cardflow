import { predict } from '../src/features.js'

// Regularized multinomial logistic regression. Fixed seed for reproducibility.
export function fitFields(rows, classes = 8) {
  const training = [...rows]
  const weights = Array.from({ length: classes }, () =>
    Array(training[0].vector.length + 1).fill(0),
  )
  let seed = 9
  for (let epoch = 0; epoch < 55; epoch++) {
    const rate = 0.055 / (1 + epoch * 0.14)
    for (let i = training.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const j = Math.floor((seed / 2 ** 32) * (i + 1))
      ;[training[i], training[j]] = [training[j], training[i]]
    }
    for (const { vector, target } of training) {
      const probs = predict(vector, weights)
      weights.forEach((row, k) => {
        const error = probs[k] - Number(target === k)
        for (let i = 0; i < row.length; i++)
          row[i] -= rate * (error * (vector[i] ?? 1) + 0.00045 * row[i])
      })
    }
  }
  return weights.map((row) => row.map((v) => +v.toFixed(4)))
}
