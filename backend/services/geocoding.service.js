const axios = require('axios');

const geocodeCache = new Map();

const reverseGeocode = async (lat, lng) => {
  if (
    lat === null || lat === undefined || lat === '' ||
    lng === null || lng === undefined || lng === '' ||
    !Number.isFinite(Number(lat)) ||
    !Number.isFinite(Number(lng))
  ) return null;

  const key = `${Number(lat).toFixed(3)},${Number(lng).toFixed(3)}`;
  if (geocodeCache.has(key)) {
    return geocodeCache.get(key);
  }

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: {
        lat: Number(lat),
        lon: Number(lng),
        format: 'json',
        addressdetails: 1,
        'accept-language': 'en'
      },
      headers: {
        'User-Agent': 'SafeNestApp/1.0'
      },
      timeout: 1500
    });

    if (response.data && response.data.display_name) {
      const address = response.data.address;
      let result = response.data.display_name;
      if (address) {
        const local = address.neighbourhood || address.suburb || address.residential || address.road || '';
        const city = address.city_district || address.city || address.town || address.village || address.county || '';
        
        if (local && city) {
          result = `${local}, ${city}`;
        } else if (local) {
          result = local;
        } else if (city) {
          result = city;
        }
      }
      geocodeCache.set(key, result);
      return result;
    }
    
    return null;
  } catch (error) {
    console.warn('[Geocoding Service] Reverse geocode skipped/timeout:', error.message);
    const fallback = `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
    geocodeCache.set(key, fallback);
    return fallback;
  }
};

module.exports = { reverseGeocode };

