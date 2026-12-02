class_name Sfx
extends Node
## 程序合成的音效（不带任何外部音频文件）。只做反馈，不影响规则。

const RATE := 22050

var _streams: Dictionary = {}
var _players: Array = []
var _next: int = 0
var volume: float = 0.8
var muted: bool = false


func _ready() -> void:
	for i in 8:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)
	_streams["click"] = _make(0.05, func(t, _n): return sin(TAU * 880.0 * t) * exp(-t * 90.0) * 0.5)
	_streams["select"] = _make(0.09, func(t, _n): return sin(TAU * (520.0 + 900.0 * t) * t) * exp(-t * 40.0) * 0.5)
	_streams["confirm"] = _make(0.22, func(t, _n):
		var f: float = 392.0 if t < 0.09 else 587.3
		var lt: float = t if t < 0.09 else t - 0.09
		return sin(TAU * f * t) * exp(-lt * 18.0) * 0.5)
	_streams["step"] = _make(0.16, func(t, n): return n * exp(-t * 30.0) * 0.22 + sin(TAU * 90.0 * t) * exp(-t * 35.0) * 0.3)
	_streams["swing"] = _make(0.2, func(t, n):
		var env: float = sin(PI * clampf(t / 0.2, 0.0, 1.0))
		return n * env * env * 0.42 * (0.5 + 0.5 * sin(TAU * (300.0 + 2600.0 * t) * t)))
	_streams["hit"] = _make(0.2, func(t, n): return sin(TAU * (150.0 - 320.0 * t) * t) * exp(-t * 22.0) * 0.8 + n * exp(-t * 60.0) * 0.5)
	_streams["block"] = _make(0.3, func(t, n):
		return (sin(TAU * 1180.0 * t) + sin(TAU * 1767.0 * t) * 0.6 + sin(TAU * 2610.0 * t) * 0.3) * exp(-t * 16.0) * 0.26 + n * exp(-t * 80.0) * 0.3)
	_streams["bow"] = _make(0.32, func(t, n):
		return sin(TAU * (240.0 + 60.0 * exp(-t * 30.0)) * t) * exp(-t * 14.0) * 0.5 + n * exp(-t * 26.0) * 0.28)
	_streams["down"] = _make(0.4, func(t, n): return sin(TAU * (95.0 - 110.0 * t) * t) * exp(-t * 9.0) * 0.8 + n * exp(-t * 20.0) * 0.25)
	_streams["qi"] = _make(0.3, func(t, _n): return (sin(TAU * 784.0 * t) + sin(TAU * 1175.0 * t) * 0.5) * exp(-t * 9.0) * 0.3)
	_streams["deny"] = _make(0.16, func(t, _n): return sin(TAU * 160.0 * t) * exp(-t * 20.0) * 0.5 * signf(sin(TAU * 40.0 * t)))
	# 五声音阶（宫商角徵羽）的拨弦
	_streams["win"] = _melody([392.0, 440.0, 523.3, 587.3, 784.0], 0.13, 0.7)
	_streams["lose"] = _melody([392.0, 329.6, 293.7, 220.0], 0.2, 0.9)
	_streams["reward"] = _melody([523.3, 659.3, 784.0], 0.1, 0.5)


func _make(seconds: float, f: Callable) -> AudioStreamWAV:
	var count: int = int(seconds * RATE)
	var data := PackedByteArray()
	data.resize(count * 2)
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261122
	for i in count:
		var t: float = float(i) / RATE
		var fade: float = minf(1.0, float(count - i) / 200.0)
		var v: float = clampf(float(f.call(t, rng.randf_range(-1.0, 1.0))) * fade, -1.0, 1.0)
		data.encode_s16(i * 2, int(v * 32000.0))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = RATE
	s.stereo = false
	s.data = data
	return s


func _melody(notes: Array, gap: float, tail: float) -> AudioStreamWAV:
	var total: float = gap * notes.size() + tail
	return _make(total, func(t, _n):
		var v: float = 0.0
		for i in notes.size():
			var lt: float = t - gap * i
			if lt >= 0.0:
				var f: float = notes[i]
				v += (sin(TAU * f * lt) + sin(TAU * f * 2.0 * lt) * 0.35 + sin(TAU * f * 3.0 * lt) * 0.12) * exp(-lt * 5.5) * 0.22
		return v)


func play(sound: String, gain: float = 1.0, pitch: float = 1.0) -> void:
	if muted or volume <= 0.001 or not _streams.has(sound):
		return
	var p: AudioStreamPlayer = _players[_next]
	_next = (_next + 1) % _players.size()
	p.stream = _streams[sound]
	p.volume_db = linear_to_db(clampf(volume * gain, 0.001, 1.0))
	p.pitch_scale = pitch
	p.play()
