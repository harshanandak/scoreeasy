import PropTypes from 'prop-types';

export default function LiveStatusPill({ status, className = '' }) {
  const live = status === 'Live';
  return (
    <span className={`${live ? 'kit-live-status' : 'kit-live-paused'} kw-status${className ? ` ${className}` : ''}`}>
      {live && <i aria-hidden="true" />}
      {status}
    </span>
  );
}
LiveStatusPill.propTypes = {
  status: PropTypes.oneOf(['Live', 'Paused', 'Final', 'Offline', 'Reconnecting', 'Abandoned', 'No result']).isRequired,
  className: PropTypes.string,
};
