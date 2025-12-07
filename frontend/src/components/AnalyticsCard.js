// src/components/AnalyticsCard.js
import React, { useEffect, useState } from 'react';
import './AnalyticsCard.css';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

function formatTimestamp(ts) {
  if (!ts) return '-';
  // Backend timestamps are unix seconds from the contract
  const d = new Date(ts * 1000);
  return d.toLocaleString();
}

export default function AnalyticsCard({ account }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [stats, setStats] = useState({
    totalConsents: 0,
    activeConsents: 0,
    expiredConsents: 0,
    expiringSoon: 0,
    lastConsentTimestamp: null,
    totalRequests: 0,
    lastRequestTimestamp: null,
  });

  useEffect(() => {
    if (!account) {
      setStats({
        totalConsents: 0,
        activeConsents: 0,
        expiredConsents: 0,
        expiringSoon: 0,
        lastConsentTimestamp: null,
        totalRequests: 0,
        lastRequestTimestamp: null,
      });
      setError(null);
      return;
    }

    fetchAnalytics(account);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  const fetchAnalytics = async (patientAddress) => {
    try {
      setLoading(true);
      setError(null);

      const [historyRes, requestsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/consent/history/${patientAddress}`),
        fetch(`${API_BASE_URL}/api/access-requests/${patientAddress}`),
      ]);

      const historyData = await historyRes.json();
      const requestsData = await requestsRes.json();

      if (!historyData.success) {
        throw new Error(historyData.error || 'Failed to fetch consent history');
      }
      if (!requestsData.success) {
        throw new Error(
          requestsData.error || 'Failed to fetch access requests'
        );
      }

      const consents = historyData.consents || [];
      const requests = requestsData.requests || [];

      const nowSec = Math.floor(Date.now() / 1000);
      const sevenDaysSec = 7 * 24 * 60 * 60;

      let totalConsents = consents.length;
      let activeConsents = 0;
      let expiredConsents = 0;
      let expiringSoon = 0;
      let lastConsentTimestamp = null;

      for (const c of consents) {
        if (c.isActive) {
          activeConsents++;
        } else {
          expiredConsents++;
        }

        if (c.timestamp && (!lastConsentTimestamp || c.timestamp > lastConsentTimestamp)) {
          lastConsentTimestamp = c.timestamp;
        }

        if (
          c.isActive &&
          c.expirationTime &&
          c.expirationTime !== 0 &&
          c.expirationTime > nowSec &&
          c.expirationTime <= nowSec + sevenDaysSec
        ) {
          expiringSoon++;
        }
      }

      let totalRequests = requests.length;
      let lastRequestTimestamp = null;

      for (const r of requests) {
        if (r.timestamp && (!lastRequestTimestamp || r.timestamp > lastRequestTimestamp)) {
          lastRequestTimestamp = r.timestamp;
        }
      }

      setStats({
        totalConsents,
        activeConsents,
        expiredConsents,
        expiringSoon,
        lastConsentTimestamp,
        totalRequests,
        lastRequestTimestamp,
      });
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setError(err.message || 'Failed to fetch analytics');
    } finally {
      setLoading(false);
    }
  };

  if (!account) {
    return (
      <div className="card analytics-card analytics-card--disabled">
        <h2>Consent Analytics</h2>
        <p>Connect your wallet to see consent statistics for this address.</p>
      </div>
    );
  }

  return (
    <div className="card analytics-card">
      <div className="analytics-header">
        <h2>Consent Analytics</h2>
        <button
          type="button"
          onClick={() => fetchAnalytics(account)}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="error-message">
          ⚠️ {error}
        </div>
      )}

      <p className="analytics-subtitle">
        Address: <code>{account}</code>
      </p>

      <div className="analytics-grid">
        <div className="analytics-item">
          <div className="label">Total Consents</div>
          <div className="value">{stats.totalConsents}</div>
        </div>

        <div className="analytics-item">
          <div className="label">Active</div>
          <div className="value value--positive">{stats.activeConsents}</div>
        </div>

        <div className="analytics-item">
          <div className="label">Expired</div>
          <div className="value value--muted">
            {stats.expiredConsents}
          </div>
        </div>

        <div className="analytics-item">
          <div className="label">Expiring in 7 days</div>
          <div className="value value--warning">{stats.expiringSoon}</div>
        </div>

        <div className="analytics-item">
          <div className="label">Access Requests</div>
          <div className="value">{stats.totalRequests}</div>
        </div>

        <div className="analytics-item analytics-item--wide">
          <div className="label">Last On-chain Activity</div>
          <div className="value value--tiny">
            {stats.lastConsentTimestamp || stats.lastRequestTimestamp
              ? formatTimestamp(
                  stats.lastConsentTimestamp || stats.lastRequestTimestamp
                )
              : 'No on-chain activity yet'}
          </div>
        </div>
      </div>
    </div>
  );
}
