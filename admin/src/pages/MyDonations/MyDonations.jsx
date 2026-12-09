import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { getDonationErrorMessage, formatDonationDate, donationStatusLabels } from '../../utils/donationApi.js'
import './MyDonations.css'

const MyDonations = ({ url, token, onUnauthorized }) => {
  const [donations, setDonations] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const fetchDonations = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await axios.get(`${url}/api/donations/my`, {
        headers: { token },
      })
      if (!response.data.success || !Array.isArray(response.data.data)) {
        throw new Error(response.data.message || 'The donation list response was invalid.')
      }
      setDonations(response.data.data)
    } catch (error) {
      const message = error instanceof Error && !error.response
        ? error.message
        : getDonationErrorMessage(error, 'Could not load donations.', onUnauthorized)
      setErrorMessage(message)
    } finally {
      setLoading(false)
    }
  }, [url, token, onUnauthorized])

  useEffect(() => {
    fetchDonations()
  }, [fetchDonations])

  return (
    <main className="my-donations-page">
      <header className="donations-list-header">
        <div>
          <p className="donation-eyebrow">Restaurant donations</p>
          <h1>My Donations</h1>
          <p>Track pickup windows and the status of your surplus food.</p>
        </div>
        <div className="donations-list-actions">
          <button className="donations-refresh-button" type="button" onClick={fetchDonations} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <Link className="donation-create-link" to="/donations/create">Create Donation</Link>
        </div>
      </header>

      {loading && <p className="donations-state" role="status">Loading donations…</p>}
      {!loading && errorMessage && (
        <div className="donations-error-state" role="alert">
          <p>{errorMessage}</p>
          <button type="button" onClick={fetchDonations}>Try again</button>
        </div>
      )}
      {!loading && !errorMessage && donations.length === 0 && (
        <div className="donations-empty-state">
          <h2>No donations yet</h2>
          <p>Your donations will appear here after you create one.</p>
          <Link className="donation-create-link" to="/donations/create">Create your first donation</Link>
        </div>
      )}
      {!loading && !errorMessage && donations.length > 0 && (
        <section className="donations-card-grid" aria-label="Your donations">
          {donations.map((donation) => (
            <article className="donation-card" key={donation._id}>
              <div className="donation-card-heading">
                <div>
                  <h2>{donation.foodName}</h2>
                  <p>{donation.category || 'Uncategorized'}</p>
                </div>
                <span className={`donation-status donation-status-${donation.status}`}>
                  {donationStatusLabels[donation.status] || donation.status}
                </span>
              </div>
              <dl className="donation-card-facts">
                <div><dt>Quantity</dt><dd>{donation.quantity} {donation.unit}</dd></div>
                <div><dt>Prepared</dt><dd>{formatDonationDate(donation.preparedAt)}</dd></div>
                <div><dt>Use by</dt><dd>{formatDonationDate(donation.useBy)}</dd></div>
                <div><dt>Pickup</dt><dd>{formatDonationDate(donation.pickupStart)} – {formatDonationDate(donation.pickupEnd)}</dd></div>
                <div><dt>Created</dt><dd>{formatDonationDate(donation.createdAt)}</dd></div>
              </dl>
              <Link className="donation-card-link" to={`/donations/${donation._id}`}>
                View donation details <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </section>
      )}
    </main>
  )
}

export default MyDonations
