import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { getDonationErrorMessage } from '../../utils/donationApi.js'
import './DonationCreate.css'

const initialForm = {
  foodName: '',
  description: '',
  category: '',
  quantity: '',
  unit: 'portions',
  dietaryType: 'other',
  allergens: '',
  preparedAt: '',
  useBy: '',
  storageInstructions: '',
  pickupStart: '',
  pickupEnd: '',
  pickupAddress: '',
  image: '',
}

const DonationCreate = ({ url, token, onUnauthorized }) => {
  const [form, setForm] = useState(initialForm)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const navigate = useNavigate()

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrorMessage('')
  }

  const validateForm = () => {
    const now = new Date()
    const preparedAt = new Date(form.preparedAt)
    const useBy = new Date(form.useBy)
    const pickupStart = new Date(form.pickupStart)
    const pickupEnd = new Date(form.pickupEnd)

    if (!form.foodName.trim() || !form.quantity || !form.unit || !form.preparedAt
      || !form.useBy || !form.pickupStart || !form.pickupEnd || !form.pickupAddress.trim()) {
      return 'Complete all required fields before creating the donation.'
    }
    if (!Number.isFinite(Number(form.quantity)) || Number(form.quantity) <= 0) {
      return 'Quantity must be greater than zero.'
    }
    if ([preparedAt, useBy, pickupStart, pickupEnd].some((date) => Number.isNaN(date.getTime()))) {
      return 'Enter valid prepared, use-by, and pickup dates.'
    }
    if (preparedAt > now) {
      return 'Prepared At cannot be in the future.'
    }
    if (useBy <= now) {
      return 'Use By must be in the future; expired food cannot be donated.'
    }
    if (useBy <= preparedAt) {
      return 'Use By must be later than Prepared At.'
    }
    if (pickupEnd <= pickupStart) {
      return 'Pickup End must be later than Pickup Start.'
    }
    if (pickupEnd <= now) {
      return 'The pickup window must still be in the future.'
    }
    if (pickupEnd > useBy) {
      return 'Pickup must finish before or at Use By.'
    }

    return ''
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    const validationMessage = validateForm()
    if (validationMessage) {
      setErrorMessage(validationMessage)
      return
    }

    const payload = {
      foodName: form.foodName.trim(),
      description: form.description.trim(),
      category: form.category.trim(),
      quantity: Number(form.quantity),
      unit: form.unit,
      dietaryType: form.dietaryType,
      allergens: form.allergens.split(',').map((allergen) => allergen.trim()).filter(Boolean),
      preparedAt: new Date(form.preparedAt).toISOString(),
      useBy: new Date(form.useBy).toISOString(),
      storageInstructions: form.storageInstructions.trim(),
      pickupStart: new Date(form.pickupStart).toISOString(),
      pickupEnd: new Date(form.pickupEnd).toISOString(),
      pickupAddress: form.pickupAddress.trim(),
      ...(form.image.trim() ? { image: form.image.trim() } : {}),
    }

    setSubmitting(true)
    setErrorMessage('')
    try {
      const response = await axios.post(`${url}/api/donations`, payload, {
        headers: { token },
      })
      if (!response.data.success) {
        throw new Error(response.data.message || 'Could not create donation.')
      }

      toast.success('Donation created successfully.')
      const createdId = response.data.data?._id
      if (createdId) {
        navigate(`/donations/${createdId}`)
      } else {
        setForm(initialForm)
      }
    } catch (error) {
      const message = error instanceof Error && !error.response
        ? error.message
        : getDonationErrorMessage(error, 'Could not create donation.', onUnauthorized)
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="donation-page">
      <header className="donation-page-header">
        <div>
          <p className="donation-eyebrow">Food recovery</p>
          <h1>Create Donation</h1>
          <p>Offer safe, surplus food for pickup by a verified NGO.</p>
        </div>
        <Link className="donation-secondary-link" to="/donations">My Donations</Link>
      </header>

      <form className="donation-form" onSubmit={onSubmit} noValidate>
        <section className="donation-form-section">
          <h2>Food information</h2>
          <div className="donation-form-grid">
            <label className="donation-field">
              <span>Food Name <b>*</b></span>
              <input name="foodName" value={form.foodName} onChange={updateField} maxLength="150" required />
            </label>
            <label className="donation-field">
              <span>Category</span>
              <input name="category" value={form.category} onChange={updateField} maxLength="100" />
            </label>
            <label className="donation-field donation-field-wide">
              <span>Description</span>
              <textarea name="description" value={form.description} onChange={updateField} rows="3" maxLength="2000" />
            </label>
            <label className="donation-field">
              <span>Quantity <b>*</b></span>
              <input name="quantity" type="number" min="0.001" step="any" value={form.quantity} onChange={updateField} required />
            </label>
            <label className="donation-field">
              <span>Unit <b>*</b></span>
              <select name="unit" value={form.unit} onChange={updateField} required>
                <option value="kg">kg</option>
                <option value="grams">grams</option>
                <option value="packets">packets</option>
                <option value="portions">portions</option>
              </select>
            </label>
            <label className="donation-field">
              <span>Dietary Type</span>
              <select name="dietaryType" value={form.dietaryType} onChange={updateField}>
                <option value="vegetarian">Vegetarian</option>
                <option value="non-vegetarian">Non-vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="donation-field">
              <span>Allergens</span>
              <input name="allergens" value={form.allergens} onChange={updateField} placeholder="Comma-separated, e.g. milk, nuts" />
            </label>
          </div>
        </section>

        <section className="donation-form-section">
          <h2>Food safety</h2>
          <div className="donation-form-grid">
            <label className="donation-field">
              <span>Prepared At <b>*</b></span>
              <input name="preparedAt" type="datetime-local" value={form.preparedAt} onChange={updateField} required />
            </label>
            <label className="donation-field">
              <span>Use By <b>*</b></span>
              <input name="useBy" type="datetime-local" min={form.preparedAt || undefined} value={form.useBy} onChange={updateField} required />
            </label>
            <label className="donation-field donation-field-wide">
              <span>Storage Instructions</span>
              <textarea name="storageInstructions" value={form.storageInstructions} onChange={updateField} rows="2" maxLength="1000" />
            </label>
          </div>
        </section>

        <section className="donation-form-section">
          <h2>Pickup information</h2>
          <div className="donation-form-grid">
            <label className="donation-field">
              <span>Pickup Start <b>*</b></span>
              <input name="pickupStart" type="datetime-local" value={form.pickupStart} onChange={updateField} required />
            </label>
            <label className="donation-field">
              <span>Pickup End <b>*</b></span>
              <input name="pickupEnd" type="datetime-local" min={form.pickupStart || undefined} max={form.useBy || undefined} value={form.pickupEnd} onChange={updateField} required />
            </label>
            <label className="donation-field donation-field-wide">
              <span>Full Pickup Address <b>*</b></span>
              <textarea name="pickupAddress" value={form.pickupAddress} onChange={updateField} rows="3" maxLength="500" required />
              <small>This private address is shared only with authorized recipients.</small>
            </label>
            <label className="donation-field donation-field-wide">
              <span>Food Image URL (optional)</span>
              <input name="image" type="url" value={form.image} onChange={updateField} maxLength="500" placeholder="https://example.com/image.jpg" />
              <small>The donation API accepts an image reference; it does not upload image files.</small>
            </label>
          </div>
        </section>

        {errorMessage && <p className="donation-form-error" role="alert">{errorMessage}</p>}
        <div className="donation-form-actions">
          <button className="donation-primary-button" type="submit" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Donation'}
          </button>
          <Link className="donation-cancel-link" to="/donations">Cancel</Link>
        </div>
      </form>
    </main>
  )
}

export default DonationCreate
