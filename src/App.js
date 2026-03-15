import React, { useState, useRef } from 'react';
import { Upload, Loader, X, Settings, Users, Clock, Zap, Target } from 'lucide-react';

export default function SmartLens() {
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [savedApiKey, setSavedApiKey] = useState(localStorage.getItem('google_api_key') || '');
  const [metrics, setMetrics] = useState(null);
  const fileInputRef = useRef(null);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file) => {
    if (file && file.type.startsWith('image/')) {
      setImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreview(reader.result);
      };
      reader.readAsDataURL(file);
      setResult(null);
      setMetrics(null);
    }
  };

  const saveApiKey = () => {
    localStorage.setItem('google_api_key', apiKey);
    setSavedApiKey(apiKey);
    setShowSettings(false);
    alert('API Key saved successfully!');
  };

  const getEmotionLabel = (likelihood) => {
    if (likelihood === 'VERY_LIKELY') return 'Very High';
    if (likelihood === 'LIKELY') return 'High';
    if (likelihood === 'POSSIBLE') return 'Moderate';
    if (likelihood === 'UNLIKELY') return 'Low';
    return 'Very Low';
  };

  const calculateAverageConfidence = (items) => {
    if (!items || items.length === 0) return 0;
    const sum = items.reduce((acc, item) => acc + (item.score || item.confidence || 0), 0);
    return Math.round((sum / items.length) * 100);
  };

  const analyzeImage = async () => {
    if (!preview) return;

    const currentApiKey = savedApiKey || apiKey;
    if (!currentApiKey) {
      alert('Please enter your Google API Key in settings');
      setShowSettings(true);
      return;
    }

    setAnalyzing(true);
    setResult(null);
    setMetrics(null);

    const startTime = performance.now();

    try {
      const base64Data = preview.split(',')[1];

      const apiUrl = 'https://vision.googleapis.com/v1/images:annotate?key=' + currentApiKey;

      const apiStartTime = performance.now();
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              image: {
                content: base64Data,
              },
              features: [
                { type: 'LABEL_DETECTION', maxResults: 10 },
                { type: 'WEB_DETECTION', maxResults: 5 },
                { type: 'IMAGE_PROPERTIES' },
                { type: 'OBJECT_LOCALIZATION', maxResults: 5 },
                { type: 'FACE_DETECTION', maxResults: 10 },
                { type: 'LANDMARK_DETECTION', maxResults: 5 },
                { type: 'LOGO_DETECTION', maxResults: 5 },
                { type: 'TEXT_DETECTION', maxResults: 5 }
              ],
            },
          ],
        }),
      });
      const apiEndTime = performance.now();

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message || 'API Error');
      }

      const annotations = data.responses[0];
      
      const labels = annotations.labelAnnotations || [];
      const tags = labels.slice(0, 5).map(label => label.description);
      
      const webDetection = annotations.webDetection || {};
      const webEntities = webDetection.webEntities || [];
      const similarSearchTerms = webEntities
        .slice(0, 3)
        .map(entity => entity.description)
        .filter(Boolean);
      
      const objects = annotations.localizedObjectAnnotations || [];
      const objectNames = objects.map(obj => obj.name);
      
      const colors = annotations.imagePropertiesAnnotation?.dominantColors?.colors || [];
      const dominantColor = colors[0]?.color || {};
      const colorHex = dominantColor.red && dominantColor.green && dominantColor.blue
        ? '#' + Math.round(dominantColor.red).toString(16).padStart(2, '0') + Math.round(dominantColor.green).toString(16).padStart(2, '0') + Math.round(dominantColor.blue).toString(16).padStart(2, '0')
        : '#000000';

      // Face Detection
      const faces = annotations.faceAnnotations || [];
      const faceData = faces.map((face, index) => {
        const emotions = [];
        if (face.joyLikelihood && face.joyLikelihood !== 'VERY_UNLIKELY' && face.joyLikelihood !== 'UNLIKELY') {
          emotions.push('Joy: ' + getEmotionLabel(face.joyLikelihood));
        }
        if (face.sorrowLikelihood && face.sorrowLikelihood !== 'VERY_UNLIKELY' && face.sorrowLikelihood !== 'UNLIKELY') {
          emotions.push('Sorrow: ' + getEmotionLabel(face.sorrowLikelihood));
        }
        if (face.angerLikelihood && face.angerLikelihood !== 'VERY_UNLIKELY' && face.angerLikelihood !== 'UNLIKELY') {
          emotions.push('Anger: ' + getEmotionLabel(face.angerLikelihood));
        }
        if (face.surpriseLikelihood && face.surpriseLikelihood !== 'VERY_UNLIKELY' && face.surpriseLikelihood !== 'UNLIKELY') {
          emotions.push('Surprise: ' + getEmotionLabel(face.surpriseLikelihood));
        }

        return {
          index: index + 1,
          confidence: Math.round(face.detectionConfidence * 100),
          emotions: emotions.length > 0 ? emotions : ['Neutral'],
          headwear: face.headwearLikelihood !== 'VERY_UNLIKELY' ? getEmotionLabel(face.headwearLikelihood) : null,
          blurred: face.blurredLikelihood === 'VERY_LIKELY' || face.blurredLikelihood === 'LIKELY'
        };
      });

      // Landmarks Detection
      const landmarks = annotations.landmarkAnnotations || [];
      const landmarkNames = landmarks.map(landmark => landmark.description);

      // Logo Detection
      const logos = annotations.logoAnnotations || [];
      const logoNames = logos.map(logo => logo.description);

      // Text Detection
      const textAnnotations = annotations.textAnnotations || [];
      const detectedText = textAnnotations.length > 0 ? textAnnotations[0].description : null;

      const mainLabel = labels[0]?.description || 'Unknown';
      let description = '';
      
      if (faces.length > 0) {
        description = 'This image contains ' + faces.length + ' human face' + (faces.length > 1 ? 's' : '') + '. ';
      }
      
      if (objectNames.length > 0) {
        description += 'Objects detected: ' + objectNames.join(', ') + '. ';
      }
      
      if (landmarks.length > 0) {
        description += 'Landmarks: ' + landmarkNames.join(', ') + '. ';
      }
      
      if (logos.length > 0) {
        description += 'Logos: ' + logoNames.join(', ') + '. ';
      }
      
      if (!description) {
        description = 'This image appears to be ' + labels.slice(0, 5).map(l => l.description).join(', ') + '.';
      }

      const category = labels[0]?.description || 'General';

      const endTime = performance.now();

      // Calculate Performance Metrics
      const performanceMetrics = {
        totalTime: Math.round(endTime - startTime),
        apiResponseTime: Math.round(apiEndTime - apiStartTime),
        processingTime: Math.round((endTime - startTime) - (apiEndTime - apiStartTime)),
        imageSize: image ? (image.size / 1024).toFixed(2) : 0,
        imageDimensions: null
      };

      // Get image dimensions
      const img = new Image();
      img.onload = () => {
        setMetrics(prev => ({
          ...prev,
          imageDimensions: img.width + ' x ' + img.height
        }));
      };
      img.src = preview;

      // Calculate Accuracy Metrics
      const accuracyMetrics = {
        labelConfidence: calculateAverageConfidence(labels),
        objectConfidence: calculateAverageConfidence(objects),
        faceConfidence: calculateAverageConfidence(faces.map(f => ({ score: f.detectionConfidence }))),
        landmarkConfidence: calculateAverageConfidence(landmarks),
        logoConfidence: calculateAverageConfidence(logos),
        textConfidence: calculateAverageConfidence(textAnnotations),
        overallConfidence: labels[0]?.score ? Math.round(labels[0].score * 100) : 0,
        totalDetections: labels.length + objects.length + faces.length + landmarks.length + logos.length + textAnnotations.length,
        featuresDetected: [
          labels.length > 0 && 'Labels',
          objects.length > 0 && 'Objects',
          faces.length > 0 && 'Faces',
          landmarks.length > 0 && 'Landmarks',
          logos.length > 0 && 'Logos',
          textAnnotations.length > 0 && 'Text'
        ].filter(Boolean)
      };

      setMetrics({
        performance: performanceMetrics,
        accuracy: accuracyMetrics
      });

      setResult({
        name: mainLabel.charAt(0).toUpperCase() + mainLabel.slice(1),
        description: description,
        category: category.charAt(0).toUpperCase() + category.slice(1),
        tags: tags,
        similarSearchTerms: similarSearchTerms.length > 0 ? similarSearchTerms : [mainLabel],
        dominantColor: colorHex,
        confidence: labels[0]?.score ? Math.round(labels[0].score * 100) : 0,
        faces: faceData,
        landmarks: landmarkNames,
        logos: logoNames,
        text: detectedText
      });
    } catch (error) {
      console.error("Analysis error:", error);
      setResult({
        name: "Analysis Error",
        description: error.message || "Failed to analyze the image. Please check your API key and try again.",
        category: "Error",
        tags: [],
        similarSearchTerms: [],
        dominantColor: '#000000',
        confidence: 0,
        faces: [],
        landmarks: [],
        logos: [],
        text: null
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const reset = () => {
    setImage(null);
    setPreview(null);
    setResult(null);
    setAnalyzing(false);
    setMetrics(null);
  };

  return (
    <div style={styles.container}>
      <style>{keyframes}</style>
      <div style={styles.header}>
        <div style={styles.logo}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
          <h1 style={styles.title}>SmartLens</h1>
        </div>
        <p style={styles.subtitle}>AI-Powered Image Analysis with Performance Metrics</p>
        <button 
          onClick={() => setShowSettings(!showSettings)} 
          style={styles.settingsButton}
        >
          <Settings size={20} /> API Settings
        </button>
      </div>

      {showSettings && (
        <div style={styles.settingsPanel}>
          <h3 style={styles.settingsTitle}>Google Cloud API Key</h3>
          <input
            type="password"
            placeholder="Enter your Google Vision API key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            style={styles.input}
          />
          <div style={styles.settingsButtons}>
            <button onClick={saveApiKey} style={styles.saveButton}>
              Save API Key
            </button>
            <button onClick={() => setShowSettings(false)} style={styles.cancelButton}>
              Cancel
            </button>
          </div>
          <p style={styles.helpText}>
            Don't have an API key? Get one from{' '}
            <a 
              href="https://console.cloud.google.com/apis/credentials" 
              target="_blank" 
              rel="noopener noreferrer"
              style={styles.link}
            >
              Google Cloud Console
            </a>
          </p>
        </div>
      )}

      <div style={styles.content}>
        {!preview ? (
          <div
            style={{
              ...styles.uploadZone,
              ...(dragActive ? styles.uploadZoneActive : {})
            }}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={48} color="#6366f1" style={styles.uploadIcon} />
            <h3 style={styles.uploadTitle}>Drop your image here</h3>
            <p style={styles.uploadText}>or click to browse</p>
            <p style={styles.uploadHint}>Supports JPG, PNG, GIF, WebP</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleChange}
              style={styles.fileInput}
            />
          </div>
        ) : (
          <div style={styles.previewContainer}>
            <button onClick={reset} style={styles.closeButton}>
              <X size={20} />
            </button>
            <img src={preview} alt="Preview" style={styles.previewImage} />
            
            {!analyzing && !result && (
              <button onClick={analyzeImage} style={styles.analyzeButton}>
                Analyze Image with SmartLens
              </button>
            )}

            {analyzing && (
              <div style={styles.loadingContainer}>
                <Loader size={32} color="#6366f1" style={styles.spinner} />
                <p style={styles.loadingText}>Analyzing image with SmartLens...</p>
              </div>
            )}

            {result && metrics && (
              <div style={styles.resultContainer}>
                {/* Performance Metrics Section */}
                <div style={styles.metricsSection}>
                  <h3 style={styles.metricsSectionTitle}>
                    <Zap size={20} style={{display: 'inline', marginRight: '0.5rem'}} />
                    Performance Metrics
                  </h3>
                  <div style={styles.metricsGrid}>
                    <div style={styles.metricCard}>
                      <Clock size={24} color="#6366f1" />
                      <div style={styles.metricContent}>
                        <div style={styles.metricValue}>{metrics.performance.totalTime}ms</div>
                        <div style={styles.metricLabel}>Total Time</div>
                      </div>
                    </div>
                    <div style={styles.metricCard}>
                      <Zap size={24} color="#10b981" />
                      <div style={styles.metricContent}>
                        <div style={styles.metricValue}>{metrics.performance.apiResponseTime}ms</div>
                        <div style={styles.metricLabel}>API Response</div>
                      </div>
                    </div>
                    <div style={styles.metricCard}>
                      <Target size={24} color="#f59e0b" />
                      <div style={styles.metricContent}>
                        <div style={styles.metricValue}>{metrics.performance.processingTime}ms</div>
                        <div style={styles.metricLabel}>Processing Time</div>
                      </div>
                    </div>
                    <div style={styles.metricCard}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="2">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                      </svg>
                      <div style={styles.metricContent}>
                        <div style={styles.metricValue}>{metrics.performance.imageSize}KB</div>
                        <div style={styles.metricLabel}>Image Size</div>
                      </div>
                    </div>
                  </div>
                  {metrics.imageDimensions && (
                    <div style={styles.additionalInfo}>
                      <strong>Resolution:</strong> {metrics.imageDimensions} pixels
                    </div>
                  )}
                </div>

                {/* Accuracy Metrics Section */}
                <div style={styles.metricsSection}>
                  <h3 style={styles.metricsSectionTitle}>
                    <Target size={20} style={{display: 'inline', marginRight: '0.5rem'}} />
                    Accuracy & Detection Metrics
                  </h3>
                  <div style={styles.accuracyGrid}>
                    <div style={styles.accuracyCard}>
                      <div style={styles.accuracyHeader}>Overall Accuracy</div>
                      <div style={styles.progressBar}>
                        <div
                          style={{
                            ...styles.progressFill,
                            width: metrics.accuracy.overallConfidence + '%',
                            background:
                              metrics.accuracy.overallConfidence >= 80
                                ? '#10b981'
                                : metrics.accuracy.overallConfidence >= 60
                                ? '#f59e0b'
                                : '#ef4444'
                          }}
                        />
                      </div>
                      <div style={styles.accuracyValue}>
                        {metrics.accuracy.overallConfidence}%
                      </div>
                    </div>

                    {metrics.accuracy.labelConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Label Detection</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.labelConfidence + '%', background: '#6366f1'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.labelConfidence}%</div>
                      </div>
                    )}

                    {metrics.accuracy.objectConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Object Detection</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.objectConfidence + '%', background: '#8b5cf6'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.objectConfidence}%</div>
                      </div>
                    )}

                    {metrics.accuracy.faceConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Face Detection</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.faceConfidence + '%', background: '#ec4899'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.faceConfidence}%</div>
                      </div>
                    )}

                    {metrics.accuracy.landmarkConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Landmark Detection</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.landmarkConfidence + '%', background: '#f59e0b'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.landmarkConfidence}%</div>
                      </div>
                    )}

                    {metrics.accuracy.logoConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Logo Detection</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.logoConfidence + '%', background: '#3b82f6'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.logoConfidence}%</div>
                      </div>
                    )}

                    {metrics.accuracy.textConfidence > 0 && (
                      <div style={styles.accuracyCard}>
                        <div style={styles.accuracyHeader}>Text Recognition</div>
                        <div style={styles.progressBar}>
                          <div style={{...styles.progressFill, width: metrics.accuracy.textConfidence + '%', background: '#10b981'}} />
                        </div>
                        <div style={styles.accuracyValue}>{metrics.accuracy.textConfidence}%</div>
                      </div>
                    )}
                  </div>

                  <div style={styles.detectionSummary}>
                    <div style={styles.summaryItem}>
                      <strong>Total Detections:</strong> {metrics.accuracy.totalDetections}
                    </div>
                    <div style={styles.summaryItem}>
                      <strong>Features Detected:</strong> {metrics.accuracy.featuresDetected.join(', ')}
                    </div>
                  </div>
                </div>

                <div style={styles.resultHeader}>
                  <h2 style={styles.resultName}>{result.name}</h2>
                  <div style={styles.badges}>
                    <span style={styles.categoryBadge}>{result.category}</span>
                    {result.confidence > 0 && (
                      <span style={styles.confidenceBadge}>
                        {result.confidence}% confident
                      </span>
                    )}
                  </div>
                </div>
                
                <div style={styles.section}>
                  <h3 style={styles.sectionTitle}>Description</h3>
                  <p style={styles.description}>{result.description}</p>
                </div>

                {result.faces && result.faces.length > 0 && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>
                      <Users size={20} style={{display: 'inline', marginRight: '0.5rem'}} />
                      Face Detection ({result.faces.length} face{result.faces.length > 1 ? 's' : ''} detected)
                    </h3>
                    <div style={styles.facesContainer}>
                      {result.faces.map((face, idx) => (
                        <div key={idx} style={styles.faceCard}>
                          <div style={styles.faceHeader}>
                            <span style={styles.faceNumber}>Face {face.index}</span>
                            <span style={styles.faceConfidence}>{face.confidence}% confidence</span>
                          </div>
                          <div style={styles.faceDetails}>
                            <div style={styles.faceDetailRow}>
                              <strong>Emotions:</strong>
                              <div style={styles.emotionTags}>
                                {face.emotions.map((emotion, i) => (
                                  <span key={i} style={styles.emotionTag}>{emotion}</span>
                                ))}
                              </div>
                            </div>
                            {face.headwear && (
                              <div style={styles.faceDetailRow}>
                                <strong>Headwear:</strong> {face.headwear} likelihood
                              </div>
                            )}
                            {face.blurred && (
                              <div style={styles.faceDetailRow}>
                                <strong>Note:</strong> Face appears blurred
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.landmarks && result.landmarks.length > 0 && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Landmarks Detected</h3>
                    <div style={styles.tagContainer}>
                      {result.landmarks.map((landmark, idx) => (
                        <span key={idx} style={styles.landmarkTag}>{landmark}</span>
                      ))}
                    </div>
                  </div>
                )}

                {result.logos && result.logos.length > 0 && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Logos Detected</h3>
                    <div style={styles.tagContainer}>
                      {result.logos.map((logo, idx) => (
                        <span key={idx} style={styles.logoTag}>{logo}</span>
                      ))}
                    </div>
                  </div>
                )}

                {result.text && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Text Detected</h3>
                    <div style={styles.textBox}>
                      {result.text}
                    </div>
                  </div>
                )}

                {result.dominantColor && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Dominant Color</h3>
                    <div style={styles.colorBox}>
                      <div 
                        style={{
                          ...styles.colorSwatch,
                          background: result.dominantColor
                        }}
                      />
                      <span style={styles.colorText}>{result.dominantColor}</span>
                    </div>
                  </div>
                )}

                {result.tags && result.tags.length > 0 && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Tags</h3>
                    <div style={styles.tagContainer}>
                      {result.tags.map((tag, idx) => (
                        <span key={idx} style={styles.tag}>{tag}</span>
                      ))}
                    </div>
                  </div>
                )}

                {result.similarSearchTerms && result.similarSearchTerms.length > 0 && (
                  <div style={styles.section}>
                    <h3 style={styles.sectionTitle}>Find Similar Images</h3>
                    <div style={styles.similarContainer}>
                      {result.similarSearchTerms.map((term, idx) => {
                        const searchUrl = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(term);
                        return (
                          <a
                            key={idx}
                            href={searchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={styles.similarLink}
                          >
                            {term}
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button onClick={reset} style={styles.newAnalysisButton}>
                  Analyze Another Image
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const keyframes = `
  @keyframes float {
    0%, 100% { transform: translateY(0px); }
    50% { transform: translateY(-10px); }
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

const styles = {
  container: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    padding: '2rem',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },
  header: {
    textAlign: 'center',
    marginBottom: '2rem',
    position: 'relative'
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1rem',
    marginBottom: '0.5rem'
  },
  title: {
    fontSize: '2.5rem',
    fontWeight: '700',
    color: 'white',
    margin: 0
  },
  subtitle: {
    fontSize: '1.1rem',
    color: 'rgba(255, 255, 255, 0.9)',
    margin: 0,
    marginBottom: '1rem'
  },
  settingsButton: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.75rem 1.5rem',
    background: 'rgba(255, 255, 255, 0.2)',
    color: 'white',
    border: '2px solid rgba(255, 255, 255, 0.3)',
    borderRadius: '10px',
    cursor: 'pointer',
    fontSize: '1rem',
    fontWeight: '600',
    transition: 'all 0.3s',
    backdropFilter: 'blur(10px)'
  },
  settingsPanel: {
    maxWidth: '500px',
    margin: '0 auto 2rem',
    background: 'white',
    borderRadius: '15px',
    padding: '2rem',
boxShadow: '0 10px 40px rgba(0, 0, 0, 0.2)'
},
settingsTitle: {
fontSize: '1.3rem',
color: '#1e293b',
marginBottom: '1rem',
marginTop: 0
},
input: {
width: '100%',
padding: '0.75rem',
fontSize: '1rem',
border: '2px solid #e2e8f0',
borderRadius: '8px',
marginBottom: '1rem',
fontFamily: 'monospace',
boxSizing: 'border-box'
},
settingsButtons: {
display: 'flex',
gap: '1rem'
},
saveButton: {
flex: 1,
padding: '0.75rem',
background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
color: 'white',
border: 'none',
borderRadius: '8px',
cursor: 'pointer',
fontSize: '1rem',
fontWeight: '600'
},
cancelButton: {
flex: 1,
padding: '0.75rem',
background: '#f1f5f9',
color: '#475569',
border: 'none',
borderRadius: '8px',
cursor: 'pointer',
fontSize: '1rem',
fontWeight: '600'
},
helpText: {
marginTop: '1rem',
fontSize: '0.9rem',
color: '#64748b',
textAlign: 'center'
},
link: {
color: '#6366f1',
textDecoration: 'none',
fontWeight: '600'
},
content: {
maxWidth: '900px',
margin: '0 auto'
},
uploadZone: {
background: 'white',
borderRadius: '20px',
padding: '4rem 2rem',
textAlign: 'center',
cursor: 'pointer',
transition: 'all 0.3s ease',
border: '3px dashed #e2e8f0',
boxShadow: '0 20px 60px rgba(0, 0, 0, 0.15)'
},
uploadZoneActive: {
borderColor: '#6366f1',
background: '#f8f9ff',
transform: 'scale(1.02)'
},
uploadIcon: {
marginBottom: '1rem',
animation: 'float 3s ease-in-out infinite'
},
uploadTitle: {
fontSize: '1.5rem',
color: '#1e293b',
marginBottom: '0.5rem'
},
uploadText: {
fontSize: '1.1rem',
color: '#64748b',
marginBottom: '1rem'
},
uploadHint: {
fontSize: '0.9rem',
color: '#94a3b8'
},
fileInput: {
display: 'none'
},
previewContainer: {
background: 'white',
borderRadius: '20px',
padding: '2rem',
boxShadow: '0 20px 60px rgba(0, 0, 0, 0.15)',
position: 'relative'
},
closeButton: {
position: 'absolute',
top: '1rem',
right: '1rem',
background: '#ef4444',
color: 'white',
border: 'none',
borderRadius: '50%',
width: '36px',
height: '36px',
display: 'flex',
alignItems: 'center',
justifyContent: 'center',
cursor: 'pointer',
transition: 'all 0.2s',
zIndex: 10
},
previewImage: {
width: '100%',
maxHeight: '400px',
objectFit: 'contain',
borderRadius: '12px',
marginBottom: '1.5rem'
},
analyzeButton: {
width: '100%',
padding: '1rem 2rem',
fontSize: '1.1rem',
fontWeight: '600',
color: 'white',
background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
border: 'none',
borderRadius: '12px',
cursor: 'pointer',
transition: 'all 0.3s',
boxShadow: '0 4px 15px rgba(102, 126, 234, 0.4)'
},
loadingContainer: {
textAlign: 'center',
padding: '2rem'
},
spinner: {
animation: 'spin 1s linear infinite',
marginBottom: '1rem'
},
loadingText: {
color: '#64748b',
fontSize: '1.1rem'
},
resultContainer: {
marginTop: '1.5rem'
},
metricsSection: {
background: 'linear-gradient(135deg, #f8f9ff 0%, #f0f4ff 100%)',
borderRadius: '15px',
padding: '1.5rem',
marginBottom: '2rem',
border: '2px solid #e2e8f0'
},
metricsSectionTitle: {
fontSize: '1.3rem',
color: '#1e293b',
marginBottom: '1rem',
marginTop: 0,
display: 'flex',
alignItems: 'center',
fontWeight: '700'
},
metricsGrid: {
display: 'grid',
gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
gap: '1rem',
marginBottom: '1rem'
},
metricCard: {
background: 'white',
borderRadius: '12px',
padding: '1rem',
display: 'flex',
flexDirection: 'column',
alignItems: 'center',
gap: '0.75rem',
boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
border: '1px solid #e2e8f0'
},
metricContent: {
textAlign: 'center',
width: '100%'
},
metricValue: {
fontSize: '1.5rem',
fontWeight: '700',
color: '#1e293b',
marginBottom: '0.25rem'
},
metricLabel: {
fontSize: '0.85rem',
color: '#64748b',
fontWeight: '500'
},
additionalInfo: {
background: 'white',
padding: '0.75rem 1rem',
borderRadius: '8px',
fontSize: '0.9rem',
color: '#475569',
textAlign: 'center'
},
accuracyGrid: {
display: 'grid',
gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
gap: '1rem',
marginBottom: '1rem'
},
accuracyCard: {
background: 'white',
borderRadius: '12px',
padding: '1rem',
boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
border: '1px solid #e2e8f0'
},
accuracyHeader: {
fontSize: '0.9rem',
color: '#64748b',
marginBottom: '0.75rem',
fontWeight: '600'
},
progressBar: {
width: '100%',
height: '8px',
background: '#e2e8f0',
borderRadius: '10px',
overflow: 'hidden',
marginBottom: '0.5rem'
},
progressFill: {
height: '100%',
transition: 'width 0.5s ease',
borderRadius: '10px'
},
accuracyValue: {
fontSize: '1.25rem',
fontWeight: '700',
color: '#1e293b',
textAlign: 'center'
},
detectionSummary: {
background: 'white',
padding: '1rem',
borderRadius: '8px',
display: 'flex',
flexDirection: 'column',
gap: '0.5rem'
},
summaryItem: {
fontSize: '0.9rem',
color: '#475569'
},
resultHeader: {
display: 'flex',
alignItems: 'center',
justifyContent: 'space-between',
marginBottom: '1.5rem',
flexWrap: 'wrap',
gap: '1rem',
paddingTop: '1rem',
borderTop: '2px solid #e2e8f0'
},
resultName: {
fontSize: '1.8rem',
color: '#1e293b',
margin: 0
},
badges: {
display: 'flex',
gap: '0.5rem',
flexWrap: 'wrap'
},
categoryBadge: {
padding: '0.5rem 1rem',
background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
color: 'white',
borderRadius: '20px',
fontSize: '0.9rem',
fontWeight: '600'
},
confidenceBadge: {
padding: '0.5rem 1rem',
background: '#10b981',
color: 'white',
borderRadius: '20px',
fontSize: '0.9rem',
fontWeight: '600'
},
section: {
marginBottom: '1.5rem'
},
sectionTitle: {
fontSize: '1.2rem',
color: '#334155',
marginBottom: '0.75rem',
fontWeight: '600',
display: 'flex',
alignItems: 'center'
},
description: {
fontSize: '1rem',
color: '#475569',
lineHeight: '1.6'
},
facesContainer: {
display: 'flex',
flexDirection: 'column',
gap: '1rem'
},
faceCard: {
background: '#f8f9ff',
borderRadius: '12px',
padding: '1rem',
border: '2px solid #e2e8f0'
},
faceHeader: {
display: 'flex',
justifyContent: 'space-between',
alignItems: 'center',
marginBottom: '0.75rem'
},
faceNumber: {
fontSize: '1rem',
fontWeight: '700',
color: '#1e293b'
},
faceConfidence: {
fontSize: '0.85rem',
color: '#10b981',
fontWeight: '600'
},
faceDetails: {
display: 'flex',
flexDirection: 'column',
gap: '0.5rem'
},
faceDetailRow: {
fontSize: '0.9rem',
color: '#475569',
display: 'flex',
flexDirection: 'column',
gap: '0.25rem'
},
emotionTags: {
display: 'flex',
flexWrap: 'wrap',
gap: '0.5rem',
marginTop: '0.25rem'
},
emotionTag: {
padding: '0.25rem 0.75rem',
background: '#ddd6fe',
color: '#5b21b6',
borderRadius: '12px',
fontSize: '0.85rem',
fontWeight: '600'
},
colorBox: {
display: 'flex',
alignItems: 'center',
gap: '1rem'
},
colorSwatch: {
width: '60px',
height: '60px',
borderRadius: '10px',
border: '2px solid #e2e8f0',
boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)'
},
colorText: {
fontSize: '1rem',
fontFamily: 'monospace',
color: '#475569',
fontWeight: '600'
},
tagContainer: {
display: 'flex',
flexWrap: 'wrap',
gap: '0.5rem'
},
tag: {
padding: '0.5rem 1rem',
background: '#f1f5f9',
color: '#475569',
borderRadius: '20px',
fontSize: '0.9rem'
},
landmarkTag: {
padding: '0.5rem 1rem',
background: '#fef3c7',
color: '#92400e',
borderRadius: '20px',
fontSize: '0.9rem',
fontWeight: '600'
},
logoTag: {
padding: '0.5rem 1rem',
background: '#dbeafe',
color: '#1e40af',
borderRadius: '20px',
fontSize: '0.9rem',
fontWeight: '600'
},
textBox: {
padding: '1rem',
background: '#f8fafc',
borderRadius: '8px',
border: '1px solid #e2e8f0',
fontFamily: 'monospace',
fontSize: '0.9rem',
color: '#334155',
whiteSpace: 'pre-wrap',
maxHeight: '200px',
overflowY: 'auto'
},
similarContainer: {
display: 'flex',
flexDirection: 'column',
gap: '0.5rem'
},
similarLink: {
padding: '0.75rem 1rem',
background: '#f8f9ff',
color: '#6366f1',
textDecoration: 'none',
borderRadius: '8px',
transition: 'all 0.2s',
border: '1px solid #e2e8f0'
},
newAnalysisButton: {
width: '100%',
padding: '1rem 2rem',
fontSize: '1rem',
fontWeight: '600',
color: '#6366f1',
background: 'white',
border: '2px solid #6366f1',
borderRadius: '12px',
cursor: 'pointer',
marginTop: '1rem',
transition: 'all 0.3s'
}
};