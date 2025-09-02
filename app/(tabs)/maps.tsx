// Polyfill for crypto.getRandomValues in Expo Go (TypeScript safe)
const g: any = typeof globalThis !== "undefined" ? globalThis : global;
if (typeof g.crypto === "undefined") {
  g.crypto = {};
}
if (typeof g.crypto.getRandomValues === "undefined") {
  g.crypto.getRandomValues = (array: Uint8Array) => {
    for (let i = 0; i < array.byteLength; i++) {
      array[i] = Math.floor(Math.random() * 256);
    }
    return array;
  };
}

import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

export default function App() {
  const [currentLocation, setCurrentLocation] = useState<{latitude: number, longitude: number} | null>(null);
  const [destination, setDestination] = useState<{latitude: number, longitude: number} | null>(null);
  const [routeCoords, setRouteCoords] = useState<{latitude: number, longitude: number}[]>([]);
  const [distance, setDistance] = useState<number>(0);
  const [fare, setFare] = useState<number>(0);
  const [locationGranted, setLocationGranted] = useState(false);
  const mapRef = useRef<MapView>(null);

  // 📍 Center map on current location
  const centerMapOnUser = async () => {
    let { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return;
    let location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const coords = { latitude: location.coords.latitude, longitude: location.coords.longitude };
    setCurrentLocation(coords);
    if (mapRef.current) {
      mapRef.current.animateToRegion({ ...coords, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 1000);
    }
  };

  // 📍 Get current location on mount
  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setLocationGranted(false);
        return;
      }
      setLocationGranted(true);
      let location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCurrentLocation({ latitude: location.coords.latitude, longitude: location.coords.longitude });
    })();
  }, []);

  // 🔹 Directions function
  const getDirections = async (placeId: string) => {
    try {
      if (!currentLocation) return;
      const apiKey = "AIzaSyCyFHITlAk9NZrq0Ck97_9irdNCwwBDLoQ";
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/directions/json?destination=place_id:${placeId}&origin=${currentLocation.latitude},${currentLocation.longitude}&key=${apiKey}`
      );
      const json = await response.json();
      if (json.routes.length) {
        const points = decodePolyline(json.routes[0].overview_polyline.points);
        setRouteCoords(points);
        // Calculate distance (in km) and fare
        let meters = json.routes[0].legs[0]?.distance?.value || 0;
        let km = meters / 1000;
        setDistance(km);
        setFare(Math.max(200, Math.round(200 + km * 70)));
        if (mapRef.current && points.length > 1) {
          mapRef.current.fitToCoordinates(points, {
            edgePadding: { top: 100, right: 50, bottom: 300, left: 50 },
            animated: true,
          });
        }
      } else {
        setDistance(0);
        setFare(0);
        console.warn("❌ No routes found");
      }
    } catch (error) {
      setDistance(0);
      setFare(0);
      console.error("Directions error:", error);
    }
  };

  // 🔹 Polyline decode function
  const decodePolyline = (t: string) => {
    let points: {latitude: number, longitude: number}[] = [];
    let index = 0, len = t.length;
    let lat = 0, lng = 0;
    while (index < len) {
      let b, shift = 0, result = 0;
      do {
        b = t.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      let dlat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += dlat;
      shift = 0;
      result = 0;
      do {
        b = t.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      let dlng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += dlng;
      points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
    }
    return points;
  };

  return (
    <View style={styles.container}>
      {/* 🔹 Map */}
      {currentLocation && (
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={{
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          }}
          showsUserLocation={true}
          followsUserLocation={true}
        >
          {/* Current Location marker */}
          <Marker coordinate={currentLocation} title="You" pinColor="blue" />
          {/* Destination marker */}
          {destination && <Marker coordinate={destination} title="Destination" />}
          {/* Route line */}
          {routeCoords.length > 0 && (
            <Polyline coordinates={routeCoords} strokeWidth={4} strokeColor="blue" />
          )}
        </MapView>
      )}
      {/* 🔹 Search Input */}
      <View style={styles.searchContainer}>
        <TextInput
          placeholder="Enter destination (e.g. Lahore Railway Station)"
          style={{ height: 48, fontSize: 18, backgroundColor: '#f0f0f0', borderRadius: 8, paddingHorizontal: 12, marginBottom: 8 }}
          onSubmitEditing={async (e) => {
            const place = e.nativeEvent.text;
            if (!place || !currentLocation) return;
            // Use OpenStreetMap Nominatim for geocoding
            try {
              const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&limit=1`);
              const data = await res.json();
              if (data && data.length > 0) {
                const destCoords = {
                  latitude: parseFloat(data[0].lat),
                  longitude: parseFloat(data[0].lon),
                };
                setDestination(destCoords);
                // Use OSRM for routing
                const routeRes = await fetch(`https://router.project-osrm.org/route/v1/driving/${currentLocation.longitude},${currentLocation.latitude};${destCoords.longitude},${destCoords.latitude}?overview=full&geometries=geojson`);
                const routeData = await routeRes.json();
                if (routeData.routes && routeData.routes.length > 0) {
                  const coords = routeData.routes[0].geometry.coordinates.map(([lon, lat]: [number, number]) => ({ latitude: lat, longitude: lon }));
                  setRouteCoords(coords);
                  const km = routeData.routes[0].distance / 1000;
                  setDistance(km);
                  setFare(Math.max(200, Math.round(200 + km * 70)));
                } else {
                  setRouteCoords([]);
                  setDistance(0);
                  setFare(0);
                  console.warn('No route found');
                }
              } else {
                setDestination(null);
                setRouteCoords([]);
                setDistance(0);
                setFare(0);
                console.warn('No place found');
              }
            } catch (err) {
              setDestination(null);
              setRouteCoords([]);
              setDistance(0);
              setFare(0);
              console.error('Geocoding or routing error', err);
            }
          }}
        />
        {/* Distance and Fare */}
        {distance > 0 && (
          <View style={{ marginTop: 10, alignItems: 'center' }}>
            <Text style={{ fontSize: 16, fontWeight: 'bold' }}>Distance: {distance.toFixed(2)} km</Text>
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#007bff' }}>Fare: PKR {fare}</Text>
          </View>
        )}
      </View>
      {/* 🔹 Floating Button */}
      <TouchableOpacity style={styles.fab} onPress={centerMapOnUser} activeOpacity={0.7}>
        <View style={styles.fabInner} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  map: { flex: 1 },
  searchContainer: {
    position: "absolute",
    bottom: 30,
    left: 20,
    right: 20,
    backgroundColor: "white",
    borderRadius: 12,
    padding: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
  },
  fab: {
    position: "absolute",
    bottom: 100,
    right: 30,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 6,
  },
  fabInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#4285F4",
  },
});
