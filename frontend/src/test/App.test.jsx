import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

describe('NutriTrack AI App', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders login screen and theme toggle when logged out', () => {
    render(<App />)
    expect(screen.getByText('NutriTrack AI')).toBeInTheDocument()
    expect(
      screen.queryByText(/Nutrition values, portion estimates, and MET-based activity energy/i),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Switch to light mode/i })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Log in' }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: 'Register' })).toBeInTheDocument()
  })

  it('renders dashboard, meals, activities, and profile tabs when authenticated', async () => {
    localStorage.setItem('auth_token', 'fake-jwt-token')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url)
      if (target.endsWith('/profile')) {
        return new Response(
          JSON.stringify({
            id: 1,
            email: 'tester@example.com',
            age: 25,
            sex: 'male',
            height_cm: 175,
            weight_kg: 70,
            calorie_goal: 2200,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (target.includes('/dashboard')) {
        return new Response(
          JSON.stringify({
            range: 'day',
            start_date: '2026-12-07',
            end_date: '2026-12-07',
            profile_complete: true,
            bmr_kcal: 1673.75,
            calorie_goal: 2200,
            totals: {
              intake_kcal: 532,
              protein_g: 22.8,
              carbs_g: 66.6,
              fat_g: 19.4,
              activity_kcal: 257.25,
              resting_expenditure_kcal: 2008.5,
              total_expenditure_kcal: 2265.75,
              energy_balance_kcal: -1733.75,
              meal_count: 1,
              activity_count: 1,
            },
            daily: [
              {
                date: '2026-12-07',
                label: 'Dec 07',
                intake_kcal: 532,
                protein_g: 22.8,
                carbs_g: 66.6,
                fat_g: 19.4,
                activity_kcal: 257.25,
                expenditure_kcal: 2265.75,
                energy_balance_kcal: -1733.75,
              },
            ],
            is_estimate: true,
            notice: 'All values are estimates; not medical advice.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (target.includes('/meals')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (target.includes('/activities/types')) {
        return new Response(
          JSON.stringify([
            {
              type: 'walking',
              label: 'Walking',
              met: 3.5,
              description: 'Moderate pace',
              source: 'Compendium of Physical Activities',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (target.includes('/activities')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (target.includes('/foods')) {
        if (target.includes('q=banana')) {
          return new Response(
            JSON.stringify([
              {
                id: 125,
                name: 'Banana (Raw)',
                kcal: 89,
                protein_g: 1.1,
                carbs_g: 22.8,
                fat_g: 0.3,
                default_serving_g: 118,
                source: 'USDA FoodData Central',
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('532 kcal')).toBeInTheDocument()
    })
    expect(screen.getByText('2,265.75 kcal')).toBeInTheDocument()

    // Header should not contain the "Estimates only" badge
    const header = document.querySelector('header')
    expect(header?.textContent).not.toMatch(/Estimates only/i)

    // Theme toggle switches between dark and light mode
    const toggleBtn = screen.getByRole('button', { name: /Switch to light mode/i })
    fireEvent.click(toggleBtn)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /Switch to dark mode/i }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Meals/i }))
    await waitFor(() => {
      expect(screen.getByText('Recognize Food from Photo')).toBeInTheDocument()
    })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search foods' }), {
      target: { value: 'banana' },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Banana \(Raw\)/ }))
    expect(screen.getByLabelText('Items / servings')).toHaveValue(1)
    expect(screen.getByLabelText('Portion (grams)')).toHaveValue(118)
    fireEvent.change(screen.getByLabelText('Items / servings'), {
      target: { value: '3' },
    })
    expect(screen.getByLabelText('Portion (grams)')).toHaveValue(354)
    expect(screen.getByText('315.1 kcal')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Activities/i }))
    await waitFor(() => {
      expect(screen.getByText('Log Physical Activity')).toBeInTheDocument()
    })
  })
})
