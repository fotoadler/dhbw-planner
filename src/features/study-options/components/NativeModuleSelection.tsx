import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { groupSource } from '../../../dhbwApi/studyOptions';
import { useModuleSelection } from '../hooks/useModuleSelection';
import { choiceLabel, sourceLabel, STUDY_OPTION_CATEGORIES } from '../model/presentation';
import type { ModuleSelectionProps } from '../model/types';

interface ModuleRow {
  id: string;
  title: string;
  detail?: string;
  checked: boolean;
}

export interface NativeModulesModel {
  groups: ModuleRow[];
  categories: { title: string; rows: ModuleRow[]; selected: number; total: number }[];
  common: ModuleRow[];
  hasCommon: boolean;
  showSearch: boolean;
  selectedCount: number;
  loading: boolean;
  error: string;
  needsSetup: boolean;
  showActions: boolean;
  noMatches: boolean;
  noOffers: boolean;
}

export const LOADING_MODULES: NativeModulesModel = {
  groups: [], categories: [], common: [], hasCommon: false, showSearch: false,
  selectedCount: 0, loading: true, error: '', needsSetup: false,
  showActions: false, noMatches: false, noOffers: false,
};

interface Props extends ModuleSelectionProps {
  onModel: (model: NativeModulesModel | null) => void;
}

export interface NativeModuleActions {
  perform: (action: string, value: unknown) => void;
}

// The iOS form uses the same per-course draft and save path as the other module picker.
export const NativeModuleSelection = forwardRef<NativeModuleActions, Props>(
  function NativeModuleSelection({ onModel, ...props }, ref) {
    const selection = useModuleSelection(props);
    const groupIds = [...new Set([
      ...selection.suggestions.filter(course => groupSource(course.name)).map(course => course.name),
      ...selection.groups,
    ])];
    const categories = STUDY_OPTION_CATEGORIES.flatMap(title => {
      const all = selection.choices.filter(offer => selection.categoryOf(offer) === title);
      const rows = selection.visibleChoices
        .filter(offer => selection.categoryOf(offer) === title)
        .map(offer => ({ id: offer.key, ...choiceLabel(offer.label), checked: selection.isChosen(offer) }));
      return rows.length ? [{ title, rows, selected: all.filter(selection.isChosen).length, total: all.length }] : [];
    });
    const model: NativeModulesModel = {
      groups: groupIds.map(id => ({ id, title: sourceLabel(id), checked: selection.groups.includes(id) })),
      categories,
      common: selection.visibleCommon.map(module => ({
        id: module.key, title: module.label, checked: !selection.hidden.includes(module.key),
      })),
      hasCommon: selection.common.length > 0,
      showSearch: selection.loading || selection.choices.length > 0,
      selectedCount: selection.chosenCount + selection.groups.length,
      loading: selection.loading,
      error: selection.error,
      needsSetup: selection.needsSetup,
      showActions: selection.dirty || selection.needsSetup,
      noMatches: Boolean(selection.query && !selection.visibleChoices.length && !selection.visibleCommon.length),
      noOffers: !selection.loading && !selection.choices.length && !groupIds.length && !selection.error,
    };

    // Stable snapshots avoid republishing a model when only the surrounding app re-renders.
    const snapshot = JSON.stringify(model);
    useEffect(() => { onModel(JSON.parse(snapshot) as NativeModulesModel); }, [onModel, snapshot]);
    useEffect(() => () => onModel(null), [onModel]);

    useImperativeHandle(ref, () => ({
      perform(action, value) {
        switch (action) {
          case 'moduleSearch':
            if (typeof value === 'string') selection.setQuery(value);
            return;
          case 'moduleGroup':
            if (typeof value === 'string' && groupIds.includes(value)) void selection.chooseGroup(value);
            return;
          case 'moduleSelect':
          case 'moduleDeselect':
            if (typeof value === 'string') selection.setChoice(value, action === 'moduleSelect');
            return;
          case 'moduleInclude':
          case 'moduleExclude':
            if (selection.common.some(module => module.key === value) && typeof value === 'string') {
              selection.toggleCommon(value, action === 'moduleInclude');
            }
            return;
          case 'moduleClear': selection.clearSelection(); return;
          case 'moduleRetry':
            if (!selection.loading) void selection.loadOffers();
            return;
          case 'moduleSave':
            if (model.showActions && !model.loading && !model.error) selection.save();
            return;
          case 'moduleDiscard': selection.discard(); return;
        }
      },
    }));
    return null;
  },
);
