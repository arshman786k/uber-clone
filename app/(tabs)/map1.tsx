import React, { useEffect, useRef, useState } from "react";
import MapView, { PROVIDER_GOOGLE, Marker, Polyline, Region } from "react-native-maps";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  TextInput,
  FlatList,
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ListRenderItem,
} from "react-native";
import { useNavigation } from "expo-router";
import { ThemedView } from "@/components/ThemedView";
import { ThemedText } from "@/components/ThemedText";

const { width, height } = Dimensions.get('window');

// Replace with your Google Maps API key
const GOOGLE_MAPS_API_KEY: string = 'AIzaSyCyFHITlAk9NZrq0Ck97_9irdNCwwBDLoQ';

// TypeScript interfaces
interface Coordinates {
  latitude: number;
  longitude: number;
}

interface PlaceSuggestion {
  place_id: string;
  description: string;
}

interface GooglePlacesResponse {
  predictions: Array<{
    place_id: string;
    description: string;
  }>;
}

interface GooglePlaceDetailsResponse {
  result: {
    geometry: {
      location: {
        lat: number;
        lng: number;
      };
    };
  };
}

interface GoogleDirectionsResponse {
  routes: Array<{
    overview_polyline: {
      points: string;
    };
  }>;
}

export default function App() {
  const mapRef = useRef<MapView>(null);
  const navigation = useNavigation();
  
  // State for source and destination
  const [source, setSource] = useState<string>('');
  const [destination, setDestination] = useState<string>('');
  const [sourceCoords, setSourceCoords] = useState<Coordinates | null>(null);
  const [destinationCoords, setDestinationCoords] = useState<Coordinates | null>(null);
  const [routeCoordinates, setRouteCoordinates] = useState<Coordinates[]>([]);
  
  // Autocomplete states
  const [sourceSuggestions, setSourceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSourceSuggestions, setShowSourceSuggestions] = useState<boolean>(false);
  const [showDestinationSuggestions, setShowDestinationSuggestions] = useState<boolean>(false);

  const INITIAL_REGION: Region = {
    latitude: 31.5497, // Lahore coordinates
    longitude: 74.3436,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  };

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={focusMap}>
          <ThemedView style={{ padding: 10 }}>
            <ThemedText>Focus</ThemedText>
          </ThemedView>
        </TouchableOpacity>
      ),
    });
  }, [navigation]);

  const focusMap = (): void => {
    if (sourceCoords && destinationCoords) {
      // Fit map to show both markers
      mapRef.current?.fitToCoordinates([sourceCoords, destinationCoords], {
        edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
        animated: true,
      });
    } else {
      mapRef.current?.animateToRegion(INITIAL_REGION, 1000);
    }
  };

  // Google Places Autocomplete
  const searchPlaces = async (input: string, isSource: boolean = true): Promise<void> => {
    if (input.length < 2) {
      isSource ? setSourceSuggestions([]) : setDestinationSuggestions([]);
      return;
    }

    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
          input
        )}&key=${GOOGLE_MAPS_API_KEY}&components=country:pk`
      );
      const data: GooglePlacesResponse = await response.json();
      
      if (data.predictions) {
        const suggestions: PlaceSuggestion[] = data.predictions.map(prediction => ({
          place_id: prediction.place_id,
          description: prediction.description,
        }));
        
        if (isSource) {
          setSourceSuggestions(suggestions);
        } else {
          setDestinationSuggestions(suggestions);
        }
      }
    } catch (error) {
      console.error('Error fetching places:', error);
    }
  };

  // Get place details from place_id
  const getPlaceDetails = async (placeId: string, isSource: boolean = true): Promise<Coordinates | undefined> => {
    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=geometry&key=${GOOGLE_MAPS_API_KEY}`
      );
      const data: GooglePlaceDetailsResponse = await response.json();
      
      if (data.result && data.result.geometry) {
        const coords: Coordinates = {
          latitude: data.result.geometry.location.lat,
          longitude: data.result.geometry.location.lng,
        };
        
        if (isSource) {
          setSourceCoords(coords);
        } else {
          setDestinationCoords(coords);
        }
        
        return coords;
      }
    } catch (error) {
      console.error('Error fetching place details:', error);
    }
    return undefined;
  };

  // Get directions from Google Directions API
  const getDirections = async (origin: Coordinates, destination: Coordinates): Promise<void> => {
    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/directions/json?origin=${origin.latitude},${origin.longitude}&destination=${destination.latitude},${destination.longitude}&key=${GOOGLE_MAPS_API_KEY}`
      );
      const data: GoogleDirectionsResponse = await response.json();
      
      if (data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const routeCoords: Coordinates[] = decodePolyline(route.overview_polyline.points);
        setRouteCoordinates(routeCoords);
        
        // Fit map to route
        mapRef.current?.fitToCoordinates(routeCoords, {
          edgePadding: { top: 100, right: 50, bottom: 100, left: 50 },
          animated: true,
        });
      }
    } catch (error) {
      console.error('Error fetching directions:', error);
      Alert.alert('Error', 'Could not get directions');
    }
  };

  // Decode polyline (Google's encoded polyline algorithm)
  const decodePolyline = (encoded: string): Coordinates[] => {
    const poly: Coordinates[] = [];
    let index: number = 0;
    const len: number = encoded.length;
    let lat: number = 0;
    let lng: number = 0;

    while (index < len) {
      let b: number;
      let shift: number = 0;
      let result: number = 0;
      
      do {
        b = encoded.charAt(index++).charCodeAt(0) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      
      const dlat: number = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
      lat += dlat;
      
      shift = 0;
      result = 0;
      
      do {
        b = encoded.charAt(index++).charCodeAt(0) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      
      const dlng: number = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
      lng += dlng;
      
      poly.push({
        latitude: lat / 1e5,
        longitude: lng / 1e5,
      });
    }
    
    return poly;
  };

  const handleSourceChange = (text: string): void => {
    setSource(text);
    setShowSourceSuggestions(true);
    searchPlaces(text, true);
  };

  const handleDestinationChange = (text: string): void => {
    setDestination(text);
    setShowDestinationSuggestions(true);
    searchPlaces(text, false);
  };

  const selectSource = async (suggestion: PlaceSuggestion): Promise<void> => {
    setSource(suggestion.description);
    setSourceSuggestions([]);
    setShowSourceSuggestions(false);
    await getPlaceDetails(suggestion.place_id, true);
  };

  const selectDestination = async (suggestion: PlaceSuggestion): Promise<void> => {
    setDestination(suggestion.description);
    setDestinationSuggestions([]);
    setShowDestinationSuggestions(false);
    await getPlaceDetails(suggestion.place_id, false);
  };

  const findPath = (): void => {
    if (!sourceCoords || !destinationCoords) {
      Alert.alert('Error', 'Please select both source and destination');
      return;
    }
    
    getDirections(sourceCoords, destinationCoords);
  };

  const clearRoute = (): void => {
    setRouteCoordinates([]);
    setSource('');
    setDestination('');
    setSourceCoords(null);
    setDestinationCoords(null);
    setSourceSuggestions([]);
    setDestinationSuggestions([]);
  };

  const renderSuggestion: ListRenderItem<PlaceSuggestion> = ({ item }, isSource?: boolean) => (
    <TouchableOpacity
      style={styles.suggestionItem}
      onPress={() => isSource ? selectSource(item) : selectDestination(item)}
    >
      <Text style={styles.suggestionText}>{item.description}</Text>
    </TouchableOpacity>
  );

  const renderSourceSuggestion: ListRenderItem<PlaceSuggestion> = ({ item }) => 
    renderSuggestion({ item }, true);

  const renderDestinationSuggestion: ListRenderItem<PlaceSuggestion> = ({ item }) => 
    renderSuggestion({ item }, false);

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <MapView
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        initialRegion={INITIAL_REGION}
        showsUserLocation={true}
        showsMyLocationButton={true}
        ref={mapRef}
      >
        {/* Source Marker */}
        {sourceCoords && (
          <Marker
            coordinate={sourceCoords}
            title="Source"
            pinColor="green"
          />
        )}
        
        {/* Destination Marker */}
        {destinationCoords && (
          <Marker
            coordinate={destinationCoords}
            title="Destination"
            pinColor="red"
          />
        )}
        
        {/* Route Polyline */}
        {routeCoordinates.length > 0 && (
          <Polyline
            coordinates={routeCoordinates}
            strokeWidth={4}
            strokeColor="#007AFF"
          />
        )}
      </MapView>

      {/* Input Controls */}
      <View style={styles.inputContainer}>
        <View style={styles.inputWrapper}>
          <TextInput
            style={styles.input}
            placeholder="Enter source location"
            value={source}
            onChangeText={handleSourceChange}
            onFocus={() => setShowSourceSuggestions(true)}
          />
          
          {showSourceSuggestions && sourceSuggestions.length > 0 && (
            <View style={styles.suggestionsContainer}>
              <FlatList<PlaceSuggestion>
                data={sourceSuggestions}
                renderItem={renderSourceSuggestion}
                keyExtractor={(item: PlaceSuggestion) => item.place_id}
                style={styles.suggestionsList}
                keyboardShouldPersistTaps="handled"
              />
            </View>
          )}
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            style={styles.input}
            placeholder="Enter destination"
            value={destination}
            onChangeText={handleDestinationChange}
            onFocus={() => setShowDestinationSuggestions(true)}
          />
          
          {showDestinationSuggestions && destinationSuggestions.length > 0 && (
            <View style={styles.suggestionsContainer}>
              <FlatList<PlaceSuggestion>
                data={destinationSuggestions}
                renderItem={renderDestinationSuggestion}
                keyExtractor={(item: PlaceSuggestion) => item.place_id}
                style={styles.suggestionsList}
                keyboardShouldPersistTaps="handled"
              />
            </View>
          )}
        </View>

        <View style={styles.buttonContainer}>
          <TouchableOpacity style={styles.findButton} onPress={findPath}>
            <Text style={styles.buttonText}>Find Path</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.clearButton} onPress={clearRoute}>
            <Text style={styles.buttonText}>Clear</Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1 
  },
  inputContainer: {
    position: 'absolute',
    top: 50,
    left: 20,
    right: 20,
    zIndex: 1,
  },
  inputWrapper: {
    position: 'relative',
    marginBottom: 10,
  },
  input: {
    backgroundColor: 'white',
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 8,
    fontSize: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  suggestionsContainer: {
    backgroundColor: 'white',
    borderRadius: 8,
    marginTop: 5,
    maxHeight: 150,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  suggestionsList: {
    maxHeight: 150,
  },
  suggestionItem: {
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  suggestionText: {
    fontSize: 14,
    color: '#333',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  findButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 12,
    paddingHorizontal: 30,
    borderRadius: 8,
    flex: 0.45,
    alignItems: 'center',
  },
  clearButton: {
    backgroundColor: '#FF3B30',
    paddingVertical: 12,
    paddingHorizontal: 30,
    borderRadius: 8,
    flex: 0.45,
    alignItems: 'center',
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
});