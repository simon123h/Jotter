<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import { useProjectStore } from '@/stores/project';
import { sanitizeTags, sanitizeTagInputString, lastTagToken } from '@/utils/tagUtils';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    suggestionsOverride?: string[];
    inputClass?: string;
    placement?: 'top' | 'bottom';
  }>(),
  {
    placeholder: '',
    suggestionsOverride: undefined,
    inputClass: '',
    placement: 'bottom',
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'enter'): void;
  (e: 'select', tag: string): void;
  (e: 'blur'): void;
}>();

const projectStore = useProjectStore();
const isDropdownOpen = ref(false);
const activeSuggestionIndex = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);

// Get all tags currently used in tasks across all projects
const existingTags = computed(() => {
  const tagsSet = new Set<string>();
  projectStore.tasks.forEach((t) => {
    if (t.tags) {
      sanitizeTags(t.tags).forEach((tag) => tagsSet.add(tag));
    }
  });
  return Array.from(tagsSet).sort();
});

// The current query is the text after the last separator
const activeTagQuery = computed(() => sanitizeTags(lastTagToken(props.modelValue))[0] ?? '');

// Set of tags already added
const currentTagsSet = computed(() => {
  return new Set(sanitizeTags(props.modelValue));
});

// Suggestions list
const tagSuggestions = computed(() => {
  const query = activeTagQuery.value;
  const baseList = props.suggestionsOverride ? sanitizeTags(props.suggestionsOverride) : existingTags.value;
  return baseList.filter((tag) => {
    const normalizedTag = tag.toLowerCase();
    if (currentTagsSet.value.has(normalizedTag)) return false;
    return normalizedTag.includes(query);
  });
});

// Reset active index when suggestions change
watch(tagSuggestions, () => {
  activeSuggestionIndex.value = 0;
});

const selectTagSuggestion = (suggestion: string) => {
  const typed = lastTagToken(props.modelValue);
  const newVal =
    props.modelValue.slice(0, props.modelValue.length - typed.length).trim() + (typed === props.modelValue ? '' : ' ') + suggestion + ', ';
  emit('update:modelValue', newVal);
  emit('select', suggestion);
  isDropdownOpen.value = true;
  nextTick(() => {
    inputRef.value?.focus();
  });
};

const handleKeyDown = (event: KeyboardEvent) => {
  const keyLower = event.key.toLowerCase();
  if (isDropdownOpen.value && tagSuggestions.value.length > 0) {
    if (keyLower === 'arrowdown') {
      event.preventDefault();
      event.stopPropagation();
      activeSuggestionIndex.value = (activeSuggestionIndex.value + 1) % tagSuggestions.value.length;
      return;
    }
    if (keyLower === 'arrowup') {
      event.preventDefault();
      event.stopPropagation();
      activeSuggestionIndex.value = (activeSuggestionIndex.value - 1 + tagSuggestions.value.length) % tagSuggestions.value.length;
      return;
    }
    if (keyLower === 'enter') {
      event.preventDefault();
      event.stopPropagation();
      selectTagSuggestion(tagSuggestions.value[activeSuggestionIndex.value]);
      isDropdownOpen.value = false;
      return;
    }
    if (keyLower === 'escape' || keyLower === 'esc') {
      event.preventDefault();
      event.stopPropagation();
      isDropdownOpen.value = false;
      return;
    }
  }

  if (keyLower === 'enter') {
    emit('enter');
  }
};

const computedInputClasses = computed(() => {
  return (
    props.inputClass ||
    'w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring'
  );
});

const computedDropdownClasses = computed(() => {
  const baseClasses =
    'absolute left-0 right-0 max-h-40 overflow-y-auto bg-theme-card border border-theme-border rounded shadow-xl z-50 p-1 space-y-0.5 scroller-thin';
  const positionClass = props.placement === 'top' ? 'bottom-full mb-1' : 'top-full mt-1';
  return `${baseClasses} ${positionClass}`;
});

defineExpose({
  focus: () => inputRef.value?.focus(),
});
</script>

<template>
  <div class="relative w-full">
    <input
      ref="inputRef"
      type="text"
      :value="modelValue"
      @input="emit('update:modelValue', sanitizeTagInputString(($event.target as HTMLInputElement).value))"
      @focus="isDropdownOpen = true"
      @blur="
        isDropdownOpen = false;
        emit('blur');
      "
      @keydown="handleKeyDown"
      :placeholder="placeholder"
      :class="computedInputClasses"
    />
    <div v-if="isDropdownOpen && tagSuggestions.length" tabindex="-1" :class="computedDropdownClasses">
      <button
        v-for="(suggestion, idx) in tagSuggestions"
        :key="suggestion"
        type="button"
        tabindex="-1"
        @mousedown.prevent="selectTagSuggestion(suggestion)"
        class="w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer font-medium"
        :class="
          idx === activeSuggestionIndex
            ? 'bg-theme-column text-theme-text-main font-semibold'
            : 'text-theme-text-card hover:bg-theme-column/80 hover:text-theme-text-main'
        "
      >
        {{ suggestion }}
      </button>
    </div>
  </div>
</template>
