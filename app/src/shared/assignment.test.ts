import { describe, expect, it } from 'vitest'
import { AWAY_GRACE_MS, NO_ASSIGNMENT, stepAssignment } from './assignment'
import { assignmentSite } from './domains'

describe('coursework sites (D84)', () => {
  it('names the learning platforms, and a school’s own Canvas or Moodle', () => {
    expect(assignmentSite('myschool.instructure.com')).toBe('Canvas')
    expect(assignmentSite('classroom.google.com')).toBe('Google Classroom')
    expect(assignmentSite('www.gradescope.com')).toBe('Gradescope')
    expect(assignmentSite('us.prairielearn.com')).toBe('PrairieLearn')
    expect(assignmentSite('canvas.ubc.ca')).toBe('Canvas')
    expect(assignmentSite('moodle.uni.edu')).toBe('Moodle')
    expect(assignmentSite('mail.google.com')).toBeNull()
    expect(assignmentSite('learn.example.com')).toBeNull()
    expect(assignmentSite(null)).toBeNull()
  })
})

describe('the coursework clock', () => {
  it('counts whole minutes on the same site, once each', () => {
    let s = stepAssignment(NO_ASSIGNMENT, 0, 'Canvas')
    expect(s.event).toBeNull()
    s = stepAssignment(s.state, 59_000, 'Canvas')
    expect(s.event).toBeNull()
    s = stepAssignment(s.state, 61_000, 'Canvas')
    expect(s.event).toEqual({ site: 'Canvas', forMin: 1 })
    expect(stepAssignment(s.state, 62_000, 'Canvas').event).toBeNull()
  })
  it('a short look away keeps the clock; a long one starts over', () => {
    let s = stepAssignment(NO_ASSIGNMENT, 0, 'Canvas')
    s = stepAssignment(s.state, 30_000, null)
    s = stepAssignment(s.state, 60_000, null)
    s = stepAssignment(s.state, 125_000, 'Canvas')
    expect(s.event).toEqual({ site: 'Canvas', forMin: 2 })
    s = stepAssignment(s.state, 130_000, null)
    s = stepAssignment(s.state, 130_000 + AWAY_GRACE_MS + 1, null)
    expect(s.state).toEqual(NO_ASSIGNMENT)
  })
  it('another site starts its own clock', () => {
    let s = stepAssignment(NO_ASSIGNMENT, 0, 'Canvas')
    s = stepAssignment(s.state, 200_000, 'Gradescope')
    expect(s.event).toBeNull()
    expect(s.state.site).toBe('Gradescope')
  })
})
