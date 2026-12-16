"""노래에서 단어와 시간을 뽑아 JSON으로 출력한다.

인자: 파일 모델 캐시폴더 시작(초) 길이(초, 0이면 전체) 참고문구목록(JSON)
참고 문구마다 한 번씩 들은 결과를 배열로 돌려준다. 빈 문구는 참고 없이 듣는다.
"""
import json
import sys

from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

path, name, cache, start, length, prompts = *sys.argv[1:4], float(sys.argv[4]), float(sys.argv[5]), json.loads(sys.argv[6])
audio = decode_audio(path, sampling_rate=16000)
begin = int(start * 16000)
audio = audio[begin: begin + int(length * 16000)] if length else audio[begin:]
model = WhisperModel(name, compute_type="int8", download_root=cache)


def listen(prompt):
    segments, _ = model.transcribe(audio, word_timestamps=True, condition_on_previous_text=False, initial_prompt=prompt or None)
    return [{"w": w.word.strip(), "s": round(start + w.start, 2), "e": round(start + w.end, 2)} for s in segments for w in s.words]


json.dump([listen(p) for p in prompts], sys.stdout, ensure_ascii=False)
