/**
 * A robust video cue system that allows registering callbacks at specific timestamps or frame numbers.
 * Supports both time-based and frame-based cue points with advanced features like range-based cues,
 * seeking support, and import/export functionality.
 * 
 * @class VideoCueSystem
 * @author Gembong Yudo P. <gembong@duabelasagency.com>
 * @version 1.0.0
 * @since 2025-07-17
 * @created 2024-07-17
 * @modified 2024-09-05
 * @modified 2024-09-09 - add LoadedMetadata callback option
 * 
 * @example
 * // Basic usage
 * const video = document.getElementById('myVideo');
 * const cueSystem = new VideoCueSystem(video, { fps: 30, debug: true });
 * 
 * // Add time-based cue
 * cueSystem.addCue(30, (data) => console.log('Triggered at', data.currentTime));
 * 
 * // Add frame-based cue
 * cueSystem.addFrameCue(720, (data) => console.log('Triggered at frame', data.frame));
 * 
 * @example
 * // Advanced usage with range-based cues
 * cueSystem.addCue(60, callback, {
 *   description: 'Chapter 1',
 *   duration: 5,
 *   onEnter: (data) => showChapterTitle(),
 *   onExit: (data) => hideChapterTitle()
 * });
 */
class VideoCueSystem {
    /**
     * Create a new VideoCueSystem instance.
     * 
     * @constructor
     * @param {HTMLVideoElement} videoElement - The video element to attach the cue system to
     * @param {Object} [options={}] - Configuration options
     * @param {number} [options.tolerance=0.14] - Tolerance for cue timing in seconds
     * @param {number} [options.fps=24] - Frames per second for frame-based calculations
     * @param {boolean} [options.useFrames=false] - Use frames instead of seconds by default
     * @param {boolean} [options.debug=false] - Enable debug logging to console
     * @param {boolean} [options.useRAF=true] - Use requestAnimationFrame for precise timing
     * @param {number} [options.rafThrottleMs=16] - RAF throttle interval in milliseconds (~60fps)
     * @param {function} [options.onLoadedMetadata] - Callback function when video metadata is loaded
     * 
     * @throws {TypeError} If videoElement is not a valid HTMLVideoElement
     * 
     * @example
     * const cueSystem = new VideoCueSystem(video, {
     *   fps: 29.97,
     *   useFrames: true,
     *   tolerance: 0.05,
     *   debug: true,
     *   onLoadedMetadata: (data) => {
     *     console.log('Video loaded:', data.duration, 'seconds');
     *   }
     * });
     */
    constructor(videoElement, options = {}) {
        this.video = videoElement;
        this.cues = new Map();
        this.activeCues = new Set();
        this.triggeredCues = new Set();
        this.tolerance = options.tolerance || 0.14; // Tolerance for cue timing in seconds
        this.fps = options.fps || 24; // Default frames per second
        this.useFrames = options.useFrames || false; // Use frames instead of seconds
        this.lastTime = 0;
        this.isPlaying = false;
        this.debug = options.debug || false;
        this.useRAF = options.useRAF !== false; // Use RAF by default
        this.rafThrottleMs = options.rafThrottleMs || 16; // ~60fps default
        this.rafId = null;
        this.lastRAFTime = 0;
        this.isDestroyed = false;
        this.onLoadedMetadata = options.onLoadedMetadata || null; // Store the callback
        
        this.init();
    }
    
    init() {
        // Bind event listeners with proper context
        this.boundTimeUpdate = () => {
            if (!this.useRAF) {
                this.handleTimeUpdate();
            }
        };
        this.boundSeeked = this.handleSeeked.bind(this);
        
        // Add event listeners
        this.video.addEventListener('timeupdate', this.boundTimeUpdate);
        this.video.addEventListener('seeked', this.boundSeeked);
        this.video.addEventListener('play', () => {
            this.isPlaying = true;
            if (this.useRAF) {
                this.startRAF();
            }
            this.log('Video playback started');
        });
        this.video.addEventListener('pause', () => {
            this.isPlaying = false;
            if (this.useRAF) {
                this.stopRAF();
            }
            this.log('Video playback paused');
        });
        this.video.addEventListener('loadedmetadata', () => {            
            this.log(`Video loaded: ${this.formatTime(this.video.duration)} duration (${this.timeToFrames(this.video.duration)} frames at ${this.fps}fps)`);
            
            // Call custom callback if provided
            if (typeof this.onLoadedMetadata === 'function') {
                try {
                    this.onLoadedMetadata({
                        duration: this.video.duration,
                        width: this.video.videoWidth,
                        height: this.video.videoHeight,
                        fps: this.fps,
                        totalFrames: this.timeToFrames(this.video.duration),
                        video: this.video
                    });
                } catch (error) {
                    this.log(`Error in loadedmetadata callback: ${error.message}`, 'error');
                }
            }
        });
        
        // Start RAF if video is already playing
        if (!this.video.paused && this.useRAF) {
            this.startRAF();
        }
        
        this.log(`Video cue system initialized (using ${this.useRAF ? 'RAF' : 'timeupdate'} for timing)`);
    }
    
    /**
     * Add a cue point
     * @param {number} time - Time in seconds OR frames (depending on useFrames setting)
     * @param {function} callback - Function to execute when cue triggers
     * @param {Object} options - Additional options
     * @param {string} options.id - Custom ID for the cue
     * @param {string} options.description - Description of the cue
     * @param {string} options.type - Type of cue (info, warning, action, subtitle)
     * @param {boolean} options.repeatable - Whether cue can trigger multiple times (default: true)
     * @param {function} options.onEnter - Callback for entering range-based cues
     * @param {function} options.onExit - Callback for exiting range-based cues
     * @param {number} options.duration - Duration in seconds OR frames (depending on useFrames setting)
     * @param {Object} options.data - Custom data to pass to callbacks
     * @param {boolean} options.useFrames - Override global useFrames setting for this cue
     * @returns {string} - The cue ID
     */
    addCue(time, callback, options = {}) {
        const cueId = options.id || `cue_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const useFramesForThisCue = options.useFrames !== undefined ? options.useFrames : this.useFrames;
        
        // Convert frame-based values to seconds if needed
        const timeInSeconds = useFramesForThisCue ? this.framesToTime(time) : parseFloat(time);
        const durationInSeconds = options.duration ? 
            (useFramesForThisCue ? this.framesToTime(options.duration) : parseFloat(options.duration)) : 0;
        
        const cue = {
            id: cueId,
            time: timeInSeconds,
            originalTime: time, // Store original value
            callback: callback,
            description: options.description || '',
            type: options.type || 'info',
            repeatable: options.repeatable !== false, // Default to true
            triggered: false,
            active: false,
            onEnter: options.onEnter || null,
            onExit: options.onExit || null,
            duration: durationInSeconds,
            originalDuration: options.duration || 0, // Store original value
            useFrames: useFramesForThisCue,
            data: options.data || {}
        };
        
        this.cues.set(cueId, cue);
        this.sortCues();
        
        const timeDisplay = useFramesForThisCue ? 
            `frame ${time} (${this.formatTime(timeInSeconds)})` : 
            this.formatTime(timeInSeconds);
        this.log(`Cue added at ${timeDisplay}: ${cue.description}`);
        
        return cueId;
    }
    
    /**
     * Add a cue using frame numbers (convenience method)
     * @param {number} frame - Frame number
     * @param {function} callback - Function to execute when cue triggers
     * @param {Object} options - Additional options
     * @returns {string} - The cue ID
     */
    addFrameCue(frame, callback, options = {}) {
        return this.addCue(frame, callback, { ...options, useFrames: true });
    }
    
    /**
     * Add a cue using timestamp (convenience method)
     * @param {number} time - Time in seconds
     * @param {function} callback - Function to execute when cue triggers
     * @param {Object} options - Additional options
     * @returns {string} - The cue ID
     */
    addTimeCue(time, callback, options = {}) {
        return this.addCue(time, callback, { ...options, useFrames: false });
    }
    
    /**
     * Remove a cue by ID
     * @param {string} cueId - ID of the cue to remove
     * @returns {boolean} - Success status
     */
    removeCue(cueId) {
        if (this.cues.has(cueId)) {
            const cue = this.cues.get(cueId);
            this.cues.delete(cueId);
            this.activeCues.delete(cueId);
            this.triggeredCues.delete(cueId);
            this.log(`Cue removed: ${cue.description}`);
            return true;
        }
        return false;
    }
    
    /**
     * Clear all cues
     */
    clearAllCues() {
        const count = this.cues.size;
        this.cues.clear();
        this.activeCues.clear();
        this.triggeredCues.clear();
        this.log(`Cleared ${count} cues`);
    }
    
    /**
     * Get all cues as an array
     * @returns {Array} - Array of cue objects
     */
    getCues() {
        return Array.from(this.cues.values());
    }
    
    /**
     * Get a specific cue by ID
     * @param {string} cueId - ID of the cue
     * @returns {Object|undefined} - The cue object or undefined
     */
    getCueById(cueId) {
        return this.cues.get(cueId);
    }
    
    /**
     * Seek video to a specific cue
     * @param {string} cueId - ID of the cue to seek to
     */
    seekToCue(cueId) {
        const cue = this.cues.get(cueId);
        if (cue) {
            this.video.currentTime = cue.time;
            this.log(`Seeked to cue: ${cue.description}`);
        }
    }
    
    /**
     * Get current video time as frame number
     * @returns {number} - Current frame number
     */
    getCurrentFrame() {
        return this.timeToFrames(this.video.currentTime);
    }
    
    /**
     * Seek video to specific frame
     * @param {number} frame - Frame number to seek to
     */
    seekToFrame(frame) {
        this.video.currentTime = this.framesToTime(frame);
        this.log(`Seeked to frame ${frame} (${this.formatTime(this.video.currentTime)})`);
    }
    
    /**
     * Get statistics about the cue system
     * @returns {Object} - Statistics object
     */
    getStats() {
        return {
            totalCues: this.cues.size,
            activeCues: this.activeCues.size,
            triggeredCues: this.triggeredCues.size,
            currentTime: this.video.currentTime,
            currentFrame: this.getCurrentFrame(),
            duration: this.video.duration || 0,
            totalFrames: this.timeToFrames(this.video.duration || 0),
            fps: this.fps,
            useFrames: this.useFrames,
            isPlaying: this.isPlaying
        };
    }
    
    /**
     * Set the FPS for frame calculations
     * @param {number} fps - Frames per second
     */
    setFPS(fps) {
        this.fps = fps;
        this.log(`FPS set to ${fps}`);
    }
    
    /**
     * Toggle between frame-based and time-based mode
     * @param {boolean} useFrames - Whether to use frames instead of seconds
     */
    setUseFrames(useFrames) {
        this.useFrames = useFrames;
        this.log(`Mode set to ${useFrames ? 'frames' : 'time'}-based`);
    }
    
    /**
     * Convert frames to time in seconds
     * @param {number} frames - Frame number
     * @returns {number} - Time in seconds
     */
    framesToTime(frames) {
        return frames / this.fps;
    }
    
    /**
     * Convert time in seconds to frame number
     * @param {number} time - Time in seconds
     * @returns {number} - Frame number (rounded)
     */
    timeToFrames(time) {
        return Math.round(time * this.fps);
    }
    
    /**
     * Export cues to JSON
     * @returns {string} - JSON string of cue data
     */
    exportCues() {
        const cueData = this.getCues().map(cue => ({
            time: cue.originalTime, // Use original values
            duration: cue.originalDuration,
            description: cue.description,
            type: cue.type,
            repeatable: cue.repeatable,
            useFrames: cue.useFrames,
            data: cue.data
        }));
        
        return JSON.stringify({
            fps: this.fps,
            useFrames: this.useFrames,
            cues: cueData
        }, null, 2);
    }
    
    /**
     * Import cues from JSON data
     * @param {string|Object} cueData - JSON string or object with cue data
     * @param {function} callbackFactory - Function that returns callback for each cue
     */
    importCues(cueData, callbackFactory) {
        const data = typeof cueData === 'string' ? JSON.parse(cueData) : cueData;
        
        // Set FPS if provided
        if (data.fps) {
            this.setFPS(data.fps);
        }
        
        // Set useFrames if provided
        if (data.useFrames !== undefined) {
            this.setUseFrames(data.useFrames);
        }
        
        const cues = data.cues || data; // Support both formats
        
        cues.forEach(cueInfo => {
            const callback = callbackFactory ? callbackFactory(cueInfo) : () => {};
            this.addCue(cueInfo.time, callback, cueInfo);
        });
        
        this.log(`Imported ${cues.length} cues`);
    }
    
    /**
     * Set tolerance for cue timing
     * @param {number} tolerance - Tolerance in seconds
     */
    setTolerance(tolerance) {
        this.tolerance = tolerance;
        this.log(`Tolerance set to ${tolerance}s`);
    }
    
    /**
     * Destroy the cue system and remove event listeners
     */
    destroy() {
        this.isDestroyed = true;
        if (this.useRAF) {
            this.stopRAF();
        }
        // Remove event listeners using the same bound functions
        this.video.removeEventListener('timeupdate', this.boundTimeUpdate);
        this.video.removeEventListener('seeked', this.boundSeeked);
        this.clearAllCues();
        this.log('Video cue system destroyed');
    }
    
    // Private methods
    
    /**
     * Start requestAnimationFrame loop for precise timing
     * @private
     */
    startRAF() {
        if (this.rafId || this.isDestroyed) return;
        
        this.lastRAFTime = performance.now();
        this.rafLoop();
        this.log('RAF loop started');
    }
    
    /**
     * Stop requestAnimationFrame loop
     * @private
     */
    stopRAF() {
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
            this.log('RAF loop stopped');
        }
    }
    
    /**
     * RAF loop function - this is where requestAnimationFrame is called
     * @private
     */
    rafLoop() {
        if (this.isDestroyed) return;
        
        const now = performance.now();
        
        // Throttle to avoid excessive checking
        if (now - this.lastRAFTime >= this.rafThrottleMs) {
            this.checkCuesRAF();
            this.lastRAFTime = now;
        }
        
        // Continue loop only if playing and RAF is enabled
        if (this.isPlaying && this.useRAF) {
            this.rafId = requestAnimationFrame(() => this.rafLoop());
        } else {
            this.rafId = null;
        }
    }
    
    /**
     * Check cues using RAF (more precise than timeupdate)
     * @private
     */
    checkCuesRAF() {
        const currentTime = this.video.currentTime;
        const isForward = currentTime >= this.lastTime;
        
        // Only check if time actually changed (avoid duplicate checks)
        if (Math.abs(currentTime - this.lastTime) > 0.001) { // 1ms threshold
            // Check all cues
            for (const [cueId, cue] of this.cues) {
                this.checkCue(cue, currentTime, isForward);
            }
            
            this.lastTime = currentTime;
        }
    }
    handleTimeUpdate() {
        const currentTime = this.video.currentTime;
        const isForward = currentTime >= this.lastTime;
        
        // Check all cues
        for (const [cueId, cue] of this.cues) {
            this.checkCue(cue, currentTime, isForward);
        }
        
        this.lastTime = currentTime;
    }
    
    handleSeeked() {
        const currentTime = this.video.currentTime;
        const frameDisplay = this.useFrames ? ` (frame ${this.getCurrentFrame()})` : '';
        this.log(`Seeked to ${this.formatTime(currentTime)}${frameDisplay}`);
        
        // Reset triggered state for cues that are now behind current time
        for (const [cueId, cue] of this.cues) {
            if (cue.repeatable) {
                if (currentTime < cue.time) {
                    cue.triggered = false;
                    this.triggeredCues.delete(cueId);
                }
            }
            
            // Handle range-based cues on seek
            const inRange = this.isInCueRange(cue, currentTime);
            if (inRange && !cue.active) {
                this.enterCue(cue);
            } else if (!inRange && cue.active) {
                this.exitCue(cue);
            }
        }
    }
    
    checkCue(cue, currentTime, isForward) {
        // Handle point-based cues
        if (cue.duration === 0) {
            // If already triggered and not repeatable, skip checking
            if (cue.triggered && !cue.repeatable) {
                return;
            }
            
            const timeDiff = Math.abs(currentTime - cue.time);
            // Only trigger if:
            // 1. We're within tolerance
            // 2. Moving forward
            // 3. Current time is greater than or equal to cue time (prevents early triggering)
            // 4. The time difference is small enough (prevents late triggering)
            const shouldTrigger = timeDiff <= this.tolerance && 
                                isForward && 
                                currentTime >= cue.time &&
                                currentTime <= (cue.time + this.tolerance);
            
            if (shouldTrigger && !this.triggeredCues.has(cue.id)) {
                this.triggerCue(cue);
            }
        }
        // Handle range-based cues
        else {
            const inRange = this.isInCueRange(cue, currentTime);
            
            if (inRange && !cue.active) {
                this.enterCue(cue);
            } else if (!inRange && cue.active) {
                this.exitCue(cue);
            }
        }
    }
    
    isInCueRange(cue, currentTime) {
        return currentTime >= cue.time && currentTime <= (cue.time + cue.duration);
    }
    
    /**
     * Create standardized cue data object with frame/time detection
     * @private
     * @param {Object} cue - The cue object
     * @returns {Object} - Standardized cue data with appropriate time/frame values
     */
    createCueData(cue) {
        const currentTime = this.video.currentTime;
        const currentFrame = this.getCurrentFrame();
        
        return {
            id: cue.id,
            time: cue.time,
            frame: this.timeToFrames(cue.time),
            originalTime: cue.originalTime,
            currentTime: currentTime,
            currentFrame: currentFrame,
            description: cue.description,
            type: cue.type,
            useFrames: cue.useFrames,
            fps: this.fps,
            data: cue.data,
            video: this.video,
            // Detection properties for frame vs time-based cues
            isFrameBased: cue.useFrames,
            primaryValue: cue.useFrames ? cue.originalTime : cue.time,
            currentPrimaryValue: cue.useFrames ? currentFrame : currentTime,
            displayTime: cue.useFrames ? `frame ${cue.originalTime}` : this.formatTime(cue.time)
        };
    }
    
    triggerCue(cue) {
        if (typeof cue.callback === 'function') {
            try {
                const cueData = this.createCueData(cue);
                
                cue.callback(cueData);
                
                cue.triggered = true;
                this.triggeredCues.add(cue.id);
                
                const timeDisplay = cue.useFrames ? 
                    `frame ${cue.originalTime}` : 
                    this.formatTime(cue.time);
                this.log(`Triggered: ${cue.description} (${cue.type}) at ${timeDisplay}`);
                
            } catch (error) {
                this.log(`Error in cue callback: ${error.message}`, 'error');
            }
        }
    }
    
    enterCue(cue) {
        cue.active = true;
        this.activeCues.add(cue.id);
        
        if (typeof cue.onEnter === 'function') {
            try {
                const cueData = this.createCueData(cue);
                
                cue.onEnter(cueData);
            } catch (error) {
                this.log(`Error in cue onEnter: ${error.message}`, 'error');
            }
        }
        
        this.log(`Entered range: ${cue.description}`);
    }
    
    exitCue(cue) {
        cue.active = false;
        this.activeCues.delete(cue.id);
        
        if (typeof cue.onExit === 'function') {
            try {
                const cueData = this.createCueData(cue);
                
                cue.onExit(cueData);
            } catch (error) {
                this.log(`Error in cue onExit: ${error.message}`, 'error');
            }
        }
        
        this.log(`Exited range: ${cue.description}`);
    }
    
    sortCues() {
        this.cues = new Map([...this.cues.entries()].sort((a, b) => a[1].time - b[1].time));
    }
    
    formatTime(seconds) {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        const ms = Math.floor((seconds % 1) * 1000);
        return ms > 0 ? `${mins}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}` : 
                       `${mins}:${secs.toString().padStart(2, '0')}`;
    }
    
    log(message, type = 'info') {
        if (this.debug) {
            const timestamp = new Date().toLocaleTimeString();
            console.log(`[VideoCueSystem ${timestamp}] ${message}`);
        }
    }
}