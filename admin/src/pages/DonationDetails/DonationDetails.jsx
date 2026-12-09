import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  donationStatusLabels,
  formatDonationDate,
  getDonationErrorMessage,
} from '../../utils/donationApi.js'
import './DonationDetails.css'

const DonationDetails = ({ url, token, onUnauthorized }) => {
  const { id } = useParams()
  const [donation, setDonation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [action, setAction] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const fetchDetails = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await axios.get(`${url}/api/donations/${encodeURIComponent(id)}`, {
        headers: { token },
      })
      if (!response.data.success || !response.data.data) {
        throw new Error(response.data.message || 'Could not load donation details.')
      }
      setDonation(response.data.data)
    } catch (error) {
      const message = error instanceof Error && !error.response
        ? error.message
        : getDonationErrorMessage(error, 'Could not load donation details.', onUnauthorized)
      setErrorMessage(message)
    } finally {
      setLoading(false)
    }
  }, [url, token, id, onUnauthorized])

  useEffect(() => {
    fetchDetails()
  }, [fetchDetails])

  const performAction = async (actionName, endpoint, confirmation, successMessage) => {
    if (!window.confirm(confirmation)) return

    setAction(actionName)
    setErrorMessage('')
    try {
      const response = await axios.patch(`${url}/api/donations/${encodeURIComponent(id)}/${endpoint}`, {}, {
        headers: { token },
      })
      if (!response.data.success) {
        throw new Error(response.data.message || `Could not ${actionName.toLowerCase()} donation.`)
      }
      toast.success(successMessage)
      await fetchDetails()
    } catch (error) {
      const message = error instanceof Error && !error.response
        ? error.message
        : getDonationErrorMessage(error, `Could not ${actionName.toLowerCase()} donation.`, onUnauthorized)
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setAction('')
    }
  }

  if (loading) {
    return <main className="donation-details-page"><p role="status">Loading donation details…</p></main>
  }

  if (errorMessage && !donation) {
    return (
      <main className="donation-details-page">
        <div className="donation-details-error" role="alert">
          <p>{errorMessage}</p>
          <button type="button" onClick={fetchDetails}>Try again</button>
        </div>
        <Link className="donation-back-link" to="/donations">Back to My Donations</Link>
      </main>
    )
  }

  if (!donation) {
    return <main className="donation-details-page"><p>Donation not found.</p></main>
  }

  const canCancel = donation.status === 'available' || donation.status === 'reserved'
  const canHandover = donation.status === 'reserved' && Boolean(donation.claimedByNgoId)
  const imageIsUrl = typeof donation.image === 'string' && /^https?:\/\//i.test(donation.image)

  return (
    <main className="donation-details-page">
      <header className="donation-details-header">
        <div>
          <Link className="donation-back-link" to="/donations">← My Donations</Link>
          <p className="donation-eyebrow">Donation details</p>
          <h1>{donation.foodName}</h1>
        </div>
        <span className={`donation-status donation-status-${donation.status}`}>
          {donationStatusLabels[donation.status] || donation.status}
        </span>
      </header>

      {errorMessage && <p className="donation-details-inline-error" role="alert">{errorMessage}</p>}

      <div className="donation-details-layout">
        <section className="donation-details-card">
          <h2>Food information</h2>
          {imageIsUrl && <img className="donation-details-image" src={donation.image} alt={donation.foodName} />}
          <dl className="donation-details-facts">
            <div><dt>Description</dt><dd>{donation.description || '—'}</dd></div>
            <div><dt>Category</dt><dd>{donation.category || 'Uncategorized'}</dd></div>
            <div><dt>Quantity</dt><dd>{donation.quantity} {donation.unit}</dd></div>
            <div><dt>Dietary type</dt><dd>{donation.dietaryType || 'other'}</dd></div>
            <div><dt>Allergens</dt><dd>{donation.allergens?.length ? donation.allergens.join(', ') : 'None listed'}</dd></div>
            <div><dt>Prepared at</dt><dd>{formatDonationDate(donation.preparedAt)}</dd></div>
            <div><dt>Use by</dt><dd>{formatDonationDate(donation.useBy)}</dd></div>
            <div><dt>Storage</dt><dd>{donation.storageInstructions || '—'}</dd></div>
            <div><dt>Created</dt><dd>{formatDonationDate(donation.createdAt)}</dd></div>
          </dl>
        </section>

        <section className="donation-details-card">
          <h2>Pickup and handover</h2>
          <dl className="donation-details-facts">
            <div><dt>Pickup start</dt><dd>{formatDonationDate(donation.pickupStart)}</dd></div>
            <div><dt>Pickup end</dt><dd>{formatDonationDate(donation.pickupEnd)}</dd></div>
            <div><dt>Pickup address</dt><dd>{donation.pickupAddress || 'Not available'}</dd></div>
            {donation.claimedByNgoId && (
              <div><dt>Claiming NGO ID</dt><dd>{String(donation.claimedByNgoId)}</dd></div>
            )}
            {donation.claimedAt && <div><dt>Claimed at</dt><dd>{formatDonationDate(donation.claimedAt)}</dd></div>}
            {donation.handedOverAt && <div><dt>Handed over</dt><dd>{formatDonationDate(donation.handedOverAt)}</dd></div>}
            {donation.completedAt && <div><dt>Completed</dt><dd>{formatDonationDate(donation.completedAt)}</dd></div>}
          </dl>
        </section>
      </div>

      <section className="donation-details-actions" aria-label="Donation actions">
        <button type="button" className="donation-refresh-button" onClick={fetchDetails} disabled={Boolean(action) || loading}>
          Refresh details
        </button>
        {canCancel && (
          <button
            type="button"
            className="donation-danger-button"
            disabled={Boolean(action)}
            onClick={() => performAction(
              'Cancel',
              'cancel',
              'Cancel this donation? This cannot be undone.',
              'Donation cancelled.'
            )}
          >
            {action === 'Cancel' ? 'Cancelling…' : 'Cancel Donation'}
          </button>
        )}
        {canHandover && (
          <button
            type="button"
            className="donation-primary-button"
            disabled={Boolean(action)}
            onClick={() => performAction(
              'Handover',
              'handover',
              'Confirm that this donation has been handed over to the claiming NGO?',
              'Handover confirmed.'
            )}
          >
            {action === 'Handover' ? 'Confirming…' : 'Confirm Handover'}
          </button>
        )}
        {donation.status === 'completed' && (
          <p className="donation-completed-note">This donation is completed. Restaurant actions are no longer available.</p>
        )}
      </section>
    </main>
  )
}

export default DonationDetails
