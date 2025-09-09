# VideoCueSystem

A robust and flexible video cue system for JavaScript that allows you to register callbacks at specific timestamps or frame numbers. Perfect for interactive videos, educational content, synchronized animations, and any application requiring precise video timing control.

## Features

- **Dual Mode Support**: Work with either time-based (seconds) or frame-based cue points
- **Range-Based Cues**: Create cues that trigger on enter/exit of time ranges
- **High Precision Timing**: Uses RequestAnimationFrame for sub-frame accuracy
- **Seeking Support**: Intelligent handling of video seeking and scrubbing
- **Import/Export**: Save and load cue configurations as JSON
- **Flexible Callbacks**: Custom data passing and error handling
- **Debug Mode**: Comprehensive logging for development
- **Event-Driven**: Clean separation between video events and cue logic

## Installation

Simply include the `VideoCueSystem.js` file in your project:

```html
<script src="VideoCueSystem.js"></script>
```

Or use it as an ES6 module:

```javascript
import VideoCueSystem from './VideoCueSystem.js';
```

## Quick Start

```javascript
// Get your video element
const video = document.getElementById('myVideo');

// Create a cue system with options
const cueSystem = new VideoCueSystem(video, {
    fps: 30,
    debug: true,
    tolerance: 0.1
});

// Add a simple time-based cue
cueSystem.addCue(30, (data) => {
    console.log('30 seconds reached!', data);
});

// Add a frame-based cue
cueSystem.addFrameCue(720, (data) => {
    console.log('Frame 720 reached!', data);
});

// Add a range-based cue with enter/exit callbacks
cueSystem.addCue(60, null, {
    duration: 10,
    description: 'Chapter 1',
    onEnter: (data) => showChapterTitle('Chapter 1'),
    onExit: (data) => hideChapterTitle()
});
```

## Constructor Options

```javascript
const cueSystem = new VideoCueSystem(videoElement, {
    tolerance: 0.14,           // Timing tolerance in seconds
    fps: 24,                   // Frames per second for calculations
    useFrames: false,          // Default to frame-based mode
    debug: false,              // Enable console logging
    useRAF: true,              // Use RequestAnimationFrame for precision
    rafThrottleMs: 16,         // RAF throttle (~60fps)
    onLoadedMetadata: (data) => {
        // Called when video metadata loads
        console.log('Duration:', data.duration);
    }
});
```

## API Reference

### Adding Cues

#### `addCue(time, callback, options)`

Add a cue point at a specific time or frame.

```javascript
// Time-based cue
cueSystem.addCue(45.5, (data) => {
    console.log('Triggered at', data.currentTime, 'seconds');
});

// With options
cueSystem.addCue(30, myCallback, {
    id: 'intro-end',
    description: 'End of introduction',
    type: 'chapter',
    repeatable: true,
    data: { chapterName: 'Introduction' }
});

// Range-based cue
cueSystem.addCue(60, null, {
    duration: 15,
    description: 'Main content section',
    onEnter: (data) => highlightSection(true),
    onExit: (data) => highlightSection(false)
});
```

#### `addFrameCue(frame, callback, options)`

Convenience method for frame-based cues.

```javascript
cueSystem.addFrameCue(1200, (data) => {
    console.log('Frame', data.currentFrame);
});
```

#### `addTimeCue(time, callback, options)`

Convenience method for time-based cues.

```javascript
cueSystem.addTimeCue(30.5, (data) => {
    console.log('Time', data.currentTime);
});
```

### Managing Cues

```javascript
// Remove a cue
cueSystem.removeCue('cue-id');

// Clear all cues
cueSystem.clearAllCues();

// Get all cues
const allCues = cueSystem.getCues();

// Get specific cue
const cue = cueSystem.getCueById('intro-end');

// Seek to a cue
cueSystem.seekToCue('intro-end');
```

### Frame Operations

```javascript
// Get current frame number
const frame = cueSystem.getCurrentFrame();

// Seek to specific frame
cueSystem.seekToFrame(1500);

// Convert between frames and time
const timeInSeconds = cueSystem.framesToTime(720);
const frameNumber = cueSystem.timeToFrames(24.5);
```

### Configuration

```javascript
// Set frames per second
cueSystem.setFPS(29.97);

// Toggle between time and frame mode
cueSystem.setUseFrames(true);

// Adjust timing tolerance
cueSystem.setTolerance(0.05);
```

### Import/Export

```javascript
// Export cues to JSON
const jsonData = cueSystem.exportCues();
localStorage.setItem('myCues', jsonData);

// Import cues from JSON
const savedCues = localStorage.getItem('myCues');
cueSystem.importCues(savedCues, (cueInfo) => {
    // Return callback function for each imported cue
    return (data) => console.log('Imported cue:', cueInfo.description);
});
```

### Statistics and Monitoring

```javascript
// Get system statistics
const stats = cueSystem.getStats();
console.log('Total cues:', stats.totalCues);
console.log('Active cues:', stats.activeCues);
console.log('Current frame:', stats.currentFrame);

// Cleanup when done
cueSystem.destroy();
```

## Callback Data Object

Every cue callback receives a comprehensive data object:

```javascript
cueSystem.addCue(30, (data) => {
    console.log({
        id: data.id,                    // Cue ID
        time: data.time,                // Cue time in seconds
        frame: data.frame,              // Cue frame number
        originalTime: data.originalTime, // Original time/frame value
        currentTime: data.currentTime,   // Current video time
        currentFrame: data.currentFrame, // Current video frame
        description: data.description,   // Cue description
        type: data.type,                // Cue type
        useFrames: data.useFrames,      // Whether this cue uses frames
        fps: data.fps,                  // Current FPS setting
        data: data.data,                // Custom data object
        video: data.video,              // Video element reference
        isFrameBased: data.isFrameBased, // Detection helper
        primaryValue: data.primaryValue, // Main time/frame value
        displayTime: data.displayTime    // Formatted display string
    });
});
```

## Advanced Examples

### Interactive Video Player

```javascript
const video = document.getElementById('player');
const cueSystem = new VideoCueSystem(video, {
    fps: 30,
    debug: true,
    onLoadedMetadata: (data) => {
        document.getElementById('duration').textContent = 
            `${Math.floor(data.duration / 60)}:${String(Math.floor(data.duration % 60)).padStart(2, '0')}`;
    }
});

// Chapter markers
const chapters = [
    { time: 0, title: 'Introduction' },
    { time: 45, title: 'Main Content' },
    { time: 120, title: 'Conclusion' }
];

chapters.forEach((chapter, index) => {
    cueSystem.addCue(chapter.time, (data) => {
        updateChapterIndicator(index, chapter.title);
        showNotification(`Now playing: ${chapter.title}`);
    }, {
        id: `chapter-${index}`,
        description: chapter.title,
        type: 'chapter'
    });
});

// Subtitle cues
const subtitles = [
    { time: 5, duration: 3, text: 'Welcome to our tutorial' },
    { time: 10, duration: 4, text: 'Today we will learn about...' }
];

subtitles.forEach((subtitle, index) => {
    cueSystem.addCue(subtitle.time, null, {
        duration: subtitle.duration,
        description: `Subtitle ${index + 1}`,
        type: 'subtitle',
        onEnter: (data) => showSubtitle(subtitle.text),
        onExit: (data) => hideSubtitle(),
        data: { text: subtitle.text }
    });
});
```

### Animation Synchronization

```javascript
const cueSystem = new VideoCueSystem(video, { fps: 24 });

// Synchronize CSS animations with video
cueSystem.addFrameCue(240, (data) => {
    document.querySelector('.logo').classList.add('fade-in');
});

cueSystem.addFrameCue(480, (data) => {
    gsap.to('.title', { duration: 1, opacity: 1, y: 0 });
});

// Data visualization sync
cueSystem.addCue(30, (data) => {
    updateChart(salesData.quarter1);
}, {
    description: 'Show Q1 data',
    type: 'data-update'
});
```

### Educational Content

```javascript
// Quiz system
const quizzes = [
    { time: 60, question: 'What is the main topic?', answers: ['A', 'B', 'C'] },
    { time: 120, question: 'Which method works best?', answers: ['X', 'Y', 'Z'] }
];

quizzes.forEach((quiz, index) => {
    cueSystem.addCue(quiz.time, (data) => {
        video.pause();
        showQuiz(quiz.question, quiz.answers, () => {
            video.play();
        });
    }, {
        id: `quiz-${index}`,
        description: `Quiz ${index + 1}`,
        type: 'interactive'
    });
});

// Progress tracking
cueSystem.addCue(180, (data) => {
    updateProgress(75);
    saveWatchProgress(data.currentTime);
});
```

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+

## Performance Notes

- Uses RequestAnimationFrame for optimal performance
- Throttled to ~60fps by default to balance precision and CPU usage
- Automatically pauses RAF loop when video is paused
- Minimal memory footprint with efficient cue storage

## License

MIT License - feel free to use in personal and commercial projects.

## Contributing

Issues and pull requests welcome! Please ensure all changes include appropriate tests and documentation.

## Version History

- **1.0.0** - Initial release with full feature set
- Support for time-based and frame-based cues
- Range-based cues with enter/exit callbacks
- Import/export functionality
- Comprehensive callback data objects
- RequestAnimationFrame precision timing